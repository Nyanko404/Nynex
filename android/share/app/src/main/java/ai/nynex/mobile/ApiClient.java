package ai.nynex.mobile;

import org.json.JSONArray;
import org.json.JSONObject;


import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/** Network adapter kept independent from the desktop Electron process. */
public final class ApiClient {
    public interface ChatListener {
        void onText(String text);
        void onThinking(String text);
        default void onUsage(JSONObject data){
             JSONObject usage=data.optJSONObject("usage"),groq=data.optJSONObject("x_groq");
             if(usage==null&&groq!=null)usage=groq.optJSONObject("usage");
             if(usage!=null)onOutputTokens(usage.optInt("completion_tokens",usage.optInt("output_tokens",-1)));
         }
         default void onOutputTokens(int count){}
         void onDone();
        void onError(String message);
    }
    public interface ModelsListener { void onModels(JSONArray models); void onError(String message); }

    public static final class RequestHandle {
        private volatile HttpURLConnection connection;
        private volatile boolean cancelled;
        private Thread worker;
        public void attach(HttpURLConnection c) { connection = c; if (cancelled && c != null) c.disconnect(); }
        public void cancel() { cancelled = true; HttpURLConnection c = connection; if (c != null) c.disconnect(); }
        public boolean isCancelled() { return cancelled; }
        void setWorker(Thread t) { worker = t; }
    }

    private ApiClient() {}

    public static RequestHandle streamChat(final String baseUrl, final String apiKey, final String model,
                                           final JSONArray messages, final ChatListener listener) {
        return streamChat(baseUrl,apiKey,model,messages,1536,listener);
    }

    public static RequestHandle streamChat(String baseUrl,String apiKey,String model,
                                           JSONArray messages,int maxTokens,ChatListener listener) {
        return streamChat(baseUrl,apiKey,model,messages,maxTokens,-1,-1,listener);
    }

    static RequestHandle streamChat(String baseUrl,String apiKey,String model,JSONArray messages,
              int maxTokens,int temperature,int topP,ChatListener listener){
        return streamChat(baseUrl,apiKey,model,messages,maxTokens,temperature,topP,"auto",listener);
    }

    static RequestHandle streamChat(String baseUrl,String apiKey,String model,JSONArray messages,
              int maxTokens,int temperature,int topP,String effort,ChatListener listener){
        final RequestHandle handle = new RequestHandle();
        Thread worker = new Thread(() -> {
            HttpURLConnection conn = null;
            try {
                URL endpoint = endpoint(baseUrl, "/chat/completions");
                // 同一要求的重試共用固定內容；輪換只改授權標頭。
                JSONObject payload = new JSONObject();
                payload.put("model",model);
                payload.put("messages",messages);
                payload.put("stream",true);
                // -1 代表模型預設，完全省略參數。
                if(temperature>=0 && temperature<=200)payload.put("temperature",temperature/100.0);
                if(topP>=0 && topP<=100)payload.put("top_p",topP/100.0);
                payload.put("max_tokens",Math.max(1,Math.min(4096,maxTokens)));
                Thinking.apply(payload,baseUrl,model,effort);
                byte[] body=payload.toString().getBytes(StandardCharsets.UTF_8);
                KeyPool pool = new KeyPool(endpoint(baseUrl, "").toString(), apiKey);
                if(pool.keys.isEmpty()){listener.onError(KeyPool.EMPTY);return;}
                attempts: for (int attempt = 0; attempt < pool.keys.size(); attempt++) {
                    String single = pool.key(attempt);
                    if (conn != null) conn.disconnect();
                    if (handle.isCancelled()) throw new java.io.InterruptedIOException();
                    // 只有在建立連線且尚未寫入內容時才允許重連，沿用系統預設網路。
                    for(int retry=0;;retry++){
                        conn = (HttpURLConnection) endpoint.openConnection();
                        conn.setInstanceFollowRedirects(false);
                        handle.attach(conn);
                        conn.setRequestMethod("POST");
                        conn.setConnectTimeout(15000);
                        conn.setReadTimeout(120000);
                        conn.setDoOutput(true);
                        conn.setRequestProperty("Accept", "text/event-stream");
                        conn.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                        if (!single.isEmpty()) conn.setRequestProperty("Authorization", "Bearer " + single);
                        conn.setFixedLengthStreamingMode(body.length);
                        if(handle.isCancelled())throw new java.io.InterruptedIOException();
                        try{
                            conn.connect();
                            break;
                        }catch(java.net.ConnectException | java.net.NoRouteToHostException | java.net.UnknownHostException e){
                            if(retry>0 || handle.isCancelled())throw e;
                            conn.disconnect();
                            Thread.sleep(500);
                        }
                    }
                    if(handle.isCancelled())throw new java.io.InterruptedIOException();
                    try (OutputStream out = conn.getOutputStream()) { out.write(body); }
                    int status = conn.getResponseCode();
                    if (status < 200 || status >= 300) {
                        String detail = readAll(conn.getErrorStream());
                        if (handle.isCancelled()) throw new java.io.InterruptedIOException();
                        if (KeyPool.limited(status, detail)) {
                            if (pool.advance(attempt,conn.getHeaderField("Retry-After"))) continue;
                            listener.onError(KeyPool.EMPTY);
                        } else listener.onError(errorForStatus(status, detail));
                        return;
                    }
                    InputStream input = conn.getInputStream();
                    if (String.valueOf(conn.getContentType()).toLowerCase(java.util.Locale.ROOT).contains("application/json")) {
                        String raw = readAll(input);
                        if (handle.isCancelled()) throw new java.io.InterruptedIOException();
                        JSONObject reply = new JSONObject(raw);
                        if (reply.has("error") && KeyPool.limited(status, raw)) {
                            if (pool.advance(attempt,conn.getHeaderField("Retry-After"))) continue;
                            listener.onError(KeyPool.EMPTY);
                            return;
                        }
                        JSONObject msg = reply.getJSONArray("choices").getJSONObject(0).getJSONObject("message");
                        if (msg.isNull("content") || msg.optString("content").trim().isEmpty()) {
                            listener.onError("模型未回傳文字。");return;
                        }
                        String answer=msg.getString("content");
                        if (handle.isCancelled()) throw new java.io.InterruptedIOException();
                        listener.onUsage(reply);
                        listener.onText(answer);
                        listener.onDone();
                        return;
                    }
                    BufferedReader reader = new BufferedReader(new InputStreamReader(input, StandardCharsets.UTF_8));
                    String line; boolean emitted = false, started = false, finished=false;
                    while (!handle.isCancelled() && (line = reader.readLine()) != null) {
                        String trimmed = line.trim();
                        if (!trimmed.startsWith("data:")) continue;
                        String data = trimmed.substring(5).trim();
                        if ("[DONE]".equals(data)){finished=true;break;}
                        try {
                            JSONObject event = new JSONObject(data);
                            if(handle.isCancelled()) break;
                            if (event.has("error")) {
                                // 已有部分輸出時不再重播，避免重複計費或拼接不同回覆。
                                if (!started && KeyPool.limited(status, data)) {
                                    if (pool.advance(attempt,conn.getHeaderField("Retry-After"))) continue attempts;
                                    listener.onError(KeyPool.EMPTY);
                                } else listener.onError("服務中斷生成，未重送訊息。");
                                return;
                            }
                            listener.onUsage(event);
                            JSONArray choices = event.optJSONArray("choices");
                            JSONObject choice=choices==null?null:choices.optJSONObject(0);
                            if(choice!=null && !choice.isNull("finish_reason") && !choice.optString("finish_reason").isEmpty())finished=true;
                            JSONObject delta=choice==null?null:choice.optJSONObject("delta");
                            if (delta != null) {
                                String thinking = delta.isNull("reasoning_content") ? "" : delta.optString("reasoning_content", "");
                                if (!thinking.isEmpty()) { started = true; listener.onThinking(thinking); }
                                String text = delta.isNull("content") ? "" : delta.optString("content", "");
                                if (!text.isEmpty()) { started = emitted = true; listener.onText(text); }
                            }
                        } catch (Exception ignored) { /* keep reading malformed provider events */ }
                    }
                    if (handle.isCancelled()) listener.onError("已停止本次生成。未重新送出相同訊息。");
                    else if (!emitted) listener.onError("Provider 未回傳可見文字，請檢查模型、Key 與端點設定。");
                    else if(!finished)listener.onError("串流未收到完成訊號，已保留部分回覆，未自動重送。");
                    else listener.onDone();
                    return;
                }
            } catch (Exception e) {
                if (handle.isCancelled()) listener.onError("已停止本次生成。未重新送出相同訊息。");
                else listener.onError(networkMessage(e));
            } finally { if (conn != null) conn.disconnect(); }
        }, "nynex-chat-stream");
        handle.setWorker(worker);
        worker.start();
        return handle;
    }

    public static void listModels(final String baseUrl, final String apiKey, final ModelsListener listener) {
        new Thread(() -> {
            HttpURLConnection conn = null;
            try {
                KeyPool pool = new KeyPool(endpoint(baseUrl, "").toString(), apiKey);
                if(pool.keys.isEmpty()){listener.onError(KeyPool.EMPTY);return;}
                attempts: for (int attempt = 0; attempt < pool.keys.size(); attempt++) {
                    String single = pool.key(attempt);
                    if (conn != null) conn.disconnect();
                    // 只有讀取模型清單的 GET 可因短暫斷線重連一次，聊天 POST 不重播。
                    int status;
                    for(int retry=0;;retry++){
                        conn=(HttpURLConnection)endpoint(baseUrl,"/models").openConnection();
                        conn.setInstanceFollowRedirects(false);
                        conn.setConnectTimeout(10000); conn.setReadTimeout(15000);
                        conn.setRequestProperty("Accept","application/json");
                        if(!single.isEmpty())conn.setRequestProperty("Authorization","Bearer "+single);
                        try{
                            status=conn.getResponseCode();
                            if(retry>0 || (status!=502 && status!=504) || conn.getHeaderField("Retry-After")!=null)break;
                        }catch(java.net.SocketTimeoutException | java.net.SocketException e){
                            if(retry>0)throw e;
                        }
                        conn.disconnect();
                        Thread.sleep(450);
                    }
                    if(status>=300 && status<400){listener.onError(errorForStatus(status,""));return;}
                    String raw = readAll(status >= 400 ? conn.getErrorStream() : conn.getInputStream());
                    if (status >= 400 && KeyPool.limited(status, raw)) {
                        if (pool.advance(attempt,conn.getHeaderField("Retry-After"))) continue;
                        listener.onError(KeyPool.EMPTY);
                        return;
                    }
                    if (status < 200 || status >= 300) { listener.onError(errorForStatus(status, raw)); return; }
                    JSONObject data = new JSONObject(raw);
                    if(data.has("error")) {
                        if(KeyPool.limited(status,raw)) {
                            if(pool.advance(attempt,conn.getHeaderField("Retry-After"))) continue;
                            listener.onError(KeyPool.EMPTY);
                        } else listener.onError("服務拒絕讀取模型清單。");
                        return;
                    }
                    if (data.optJSONArray("data")==null) {listener.onError("服務未回傳模型清單。");return;}
                    JSONArray models = new JSONArray();
                    JSONArray list = data.optJSONArray("data");
                    if (list != null) for (int i = 0; i < list.length(); i++) {
                        JSONObject item = list.optJSONObject(i); if (item != null && !item.optString("id").isEmpty()) models.put(item);
                    }
                    listener.onModels(models);
                    return;
                }
            } catch (Exception e) { listener.onError(networkMessage(e)); }
            finally { if (conn != null) conn.disconnect(); }
        }, "nynex-model-list").start();
    }

    interface SearchListener {
        void results(JSONArray items);
        void error(String message);
        default void exhausted(){error("Tavily "+KeyPool.EMPTY);}
    }

    // 搜尋獨立於模型路由，只送查詢詞與搜尋選項。測試僅能改接本機。
    static RequestHandle search(String keys,String query,boolean news,SearchListener callback){
        return searchAt("https://api.tavily.com",keys,query,news,callback);
    }

    static RequestHandle searchAt(String base,String keys,String query,boolean news,SearchListener callback){
        RequestHandle handle=new RequestHandle();
        Thread thread=new Thread(()->{
            HttpURLConnection conn=null;
            try{
                URL url=endpoint(base,"/search");
                if(!"https://api.tavily.com".equals(base) && !"127.0.0.1".equals(url.getHost()))
                    throw new IllegalArgumentException();
                if(query.trim().isEmpty() || query.length()>400 || KeyPool.normalize(keys).isEmpty()){
                    callback.error("請設定 Tavily Key 並輸入 1 到 400 字的查詢詞。");return;
                }
                byte[] body=new JSONObject().put("query",query.trim()).put("topic",news?"news":"general")
                    .put("search_depth","basic").put("max_results",5).put("auto_parameters",false)
                    .put("include_answer",false).put("include_raw_content",false).put("include_images",false)
                    .toString().getBytes(StandardCharsets.UTF_8);
                KeyPool pool=new KeyPool(url.toString(),keys);
                for(int i=0;i<pool.keys.size() && !handle.isCancelled();i++){
                    conn=(HttpURLConnection)url.openConnection();
                    conn.setInstanceFollowRedirects(false);
                    conn.setConnectTimeout(12000);conn.setReadTimeout(25000);
                    conn.setRequestMethod("POST");conn.setDoOutput(true);
                    conn.setRequestProperty("Authorization","Bearer "+pool.key(i));
                    conn.setRequestProperty("Content-Type","application/json");
                    conn.setFixedLengthStreamingMode(body.length);
                    handle.attach(conn);
                    if(handle.isCancelled())return;
                    try(OutputStream out=conn.getOutputStream()){out.write(body);}
                    int status=conn.getResponseCode();
                    if(handle.isCancelled())return;
                    if(status==432 || status==433 || status==429 || status==402){
                        pool.advance(i,conn.getHeaderField("Retry-After"));
                        conn.disconnect();continue;
                    }
                    if(status!=200){
                        callback.error(status==401?"Tavily Key 驗證失敗，請至設定更新。":"搜尋失敗（HTTP "+status+"）");
                        return;
                    }
                    JSONArray results=new JSONObject(readAll(conn.getInputStream())).getJSONArray("results");
                    JSONArray items=new JSONArray();
                    java.util.Set<String> seen=new java.util.HashSet<>();
                    for(int k=0;k<results.length() && items.length()<5;k++){
                        JSONObject item=results.optJSONObject(k);
                        if(item==null)continue;
                        String link=item.optString("url").trim();
                        try{
                            URI uri=URI.create(link);
                            if(!"https".equalsIgnoreCase(uri.getScheme()) || uri.getHost()==null ||
                                uri.getUserInfo()!=null || link.length()>600 || !seen.add(link))continue;
                            items.put(new JSONObject().put("url",link).put("host",uri.getHost())
                                .put("title",RoleContext.clip(item.optString("title",uri.getHost()),110))
                                .put("content",RoleContext.clip(item.optString("content"),380)));
                        }catch(IllegalArgumentException ignored){ /* 略過無效來源 */ }
                    }
                    if(handle.isCancelled())return;
                    if(items.length()==0)callback.error("查無可用來源，請調整搜尋詞。");
                    else callback.results(items);
                    return;
                }
                if(!handle.isCancelled())callback.exhausted();
            }catch(Exception e){if(!handle.isCancelled())callback.error(networkMessage(e));}
            finally{if(conn!=null)conn.disconnect();}
        },"nynex-tavily");
        handle.setWorker(thread);
        thread.start();
        return handle;
    }

    static String bingUrl(String query,boolean rss)throws Exception{
        return "https://www.bing.com/search?q="+java.net.URLEncoder.encode(query,"UTF-8")+
            (rss?"&format=rss&mkt=zh-TW":"");
    }

    // 公開 RSS 可能沒有結果。只解析清單，絕不執行網頁或載入外部 XML。
    static JSONArray parseBing(String xml)throws Exception{
        if(xml.length()>550000 || xml.contains("<!DOCTYPE") || xml.contains("<!ENTITY"))
            throw new IllegalArgumentException();
        JSONArray items=new JSONArray();
        javax.xml.parsers.SAXParserFactory factory=javax.xml.parsers.SAXParserFactory.newInstance();
        factory.setNamespaceAware(true);
        factory.newSAXParser().parse(new org.xml.sax.InputSource(new java.io.StringReader(xml)),
            new org.xml.sax.helpers.DefaultHandler(){
                String title="",link="",summary="";
                boolean inside=false;
                final StringBuilder value=new StringBuilder();
                final java.util.Set<String> seen=new java.util.HashSet<>();
                public org.xml.sax.InputSource resolveEntity(String id,String system)throws org.xml.sax.SAXException{
                    throw new org.xml.sax.SAXException("不允許外部資料");
                }
                public void startElement(String uri,String name,String q,org.xml.sax.Attributes attrs){
                    value.setLength(0);
                    if(name.equals("item")){inside=true;title=link=summary="";}
                }
                public void characters(char[] c,int start,int len){if(inside)value.append(c,start,len);}
                public void endElement(String uri,String name,String q){
                    if(!inside)return;
                    if(name.equals("title"))title=value.toString().trim();
                    if(name.equals("description"))summary=value.toString().trim();
                    if(name.equals("link"))link=value.toString().trim();
                    if(name.equals("item")){
                        inside=false;
                        try{
                            URI dest=URI.create(link);
                            if(items.length()>=5 || title.isEmpty() || link.length()>600 ||
                               !"https".equalsIgnoreCase(dest.getScheme()) || dest.getHost()==null ||
                               dest.getUserInfo()!=null || !seen.add(link))return;
                            items.put(new JSONObject().put("host",dest.getHost()).put("url",link)
                                .put("title",RoleContext.clip(title,110)).put("content",RoleContext.clip(summary,380)));
                        }catch(Exception ignored){ /* 跳過無法解析的單筆來源 */ }
                    }
                }
            });
        return items;
    }

    static RequestHandle bing(String query,SearchListener callback){
        RequestHandle handle=new RequestHandle();
        Thread worker=new Thread(()->{
            HttpURLConnection conn=null;
            try{
                conn=(HttpURLConnection)new URL(bingUrl(query,true)).openConnection();
                conn.setInstanceFollowRedirects(false);
                conn.setConnectTimeout(10000);conn.setReadTimeout(15000);
                conn.setRequestProperty("Accept","application/rss+xml, application/xml");
                conn.setRequestProperty("User-Agent","Nynex/3.3 (Android; user-initiated search)");
                handle.attach(conn);
                if(handle.isCancelled())return;
                if(conn.getResponseCode()!=200)throw new java.io.IOException();
                StringBuilder xml=new StringBuilder();
                try(InputStreamReader reader=new InputStreamReader(conn.getInputStream(),StandardCharsets.UTF_8)){
                    char[] buf=new char[4096];int n;
                    while((n=reader.read(buf))!=-1){
                        if(handle.isCancelled())return;
                        xml.append(buf,0,n);
                        if(xml.length()>550000)throw new java.io.IOException();
                    }
                }
                JSONArray list=parseBing(xml.toString());
                if(handle.isCancelled())return;
                if(list.length()==0)callback.error("Bing 未提供可用來源。");
                else callback.results(list);
            }catch(Exception invalid){if(!handle.isCancelled())callback.error("Bing RSS 目前無法讀取。");}
            finally{if(conn!=null)conn.disconnect();}
        },"nynex-bing");
        handle.setWorker(worker);worker.start();
        return handle;
    }

    static URL endpoint(String baseUrl, String path) throws Exception {
        if (baseUrl == null || baseUrl.trim().isEmpty()) throw new IllegalArgumentException("請先設定 HTTPS API Base URL。");
        String raw = baseUrl.trim();
        URI uri = URI.create(raw);
        boolean localHttp = "http".equalsIgnoreCase(uri.getScheme()) && ("localhost".equalsIgnoreCase(uri.getHost()) || "127.0.0.1".equals(uri.getHost()));
        if (!"https".equalsIgnoreCase(uri.getScheme()) && !localHttp) throw new IllegalArgumentException("API Base URL 必須使用 HTTPS；僅允許 localhost 使用 HTTP。");
        if(uri.getHost()==null || uri.getUserInfo()!=null || uri.getQuery()!=null || uri.getFragment()!=null)
            throw new IllegalArgumentException("請檢查 API 網址。");
        // 接受完整相容端點，避免路徑重複拼接。
        raw=raw.replaceAll("/+$","");
        if(uri.getPath()!=null && !uri.getPath().isEmpty())raw=raw.replaceFirst("/(?:chat/completions|models)$","");
        return new URL(raw + path);
    }

    static String readAll(InputStream input) {
        if (input == null) return "";
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(input, StandardCharsets.UTF_8))) {
            StringBuilder out = new StringBuilder(); String line;
            while ((line = reader.readLine()) != null) {
                if(out.length()+line.length()>4000000)return "";
                out.append(line).append('\n');
            }
            return out.toString();
        } catch (Exception ignored) { return ""; }
    }

    private static String errorForStatus(int status, String detail) {
        if (status>=300 && status<400) return "端點要求重新導向，請填入最終 API 網址。";
        if (status>=500) return "上游服務暫時異常（"+status+"），請稍後再試。";
        if (status == 401) return "API Key 驗證失敗（401），請檢查此 Provider／模型的 Key。";
        if (status == 403) return "服務拒絕存取（403），請檢查帳號、端點與模型權限。";
        if (status == 429) return "達到上游用量限制（429）；額度資料由服務提供才會顯示。";
        return "API 錯誤（" + status + "），請檢查模型與服務設定。";
    }

    private static String networkMessage(Exception e) {
        if(e instanceof javax.net.ssl.SSLException)return "無法驗證加密連線，請檢查端點與裝置時間。";
        if (e instanceof java.net.SocketTimeoutException) return "服務回應逾時，請稍後再試。";
        if (e instanceof java.net.UnknownHostException) return "找不到服務主機，請檢查網址與網路。";
        if (e instanceof org.json.JSONException) return "服務回傳的資料格式不相容，請檢查端點與模型。";
        if (e instanceof IllegalArgumentException) return "請確認 API 網址與金鑰格式。";
        return "連線中斷，請檢查網路與服務狀態。";
    }

}
