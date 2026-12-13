package ai.nynex.mobile;

import com.sun.net.httpserver.HttpServer;
import java.net.*;
import java.util.*;
import java.util.concurrent.*;
import java.nio.charset.StandardCharsets;
import org.json.*;

// 只使用本機 HTTP 模擬伺服器與假金鑰。
public class RotationTest {
    static List<String> auth = new CopyOnWriteArrayList<>(), bodies = new CopyOnWriteArrayList<>();
    static String url;
    static JSONArray input;
    static JSONObject msg(String who,String text) {
        return new JSONObject().put("role",who).put("content",text);
    }
    static String run(String keys) throws Exception {
        auth.clear(); bodies.clear();
        CompletableFuture<String> result = new CompletableFuture<>();
        ApiClient.streamChat(url, keys, "openai/gpt-oss-20b", input, 768, 125, 82, "medium", new ApiClient.ChatListener(){
            String text="";
            public void onThinking(String s){}
            public void onText(String s){text+=s;}
            public void onDone(){result.complete(text);}
            public void onError(String s){result.complete("error:"+s);}
        });
        return result.get(5,TimeUnit.SECONDS);
    }
    public static void main(String[] args) throws Exception {
        JSONObject role=new JSONObject().put("id","r").put("name","星");
        JSONArray ms=new JSONArray().put(msg("user","記住月光約定"));
        for(int i=0;i<100;i++) ms.put(msg(i%2==0?"assistant":"user","場景"+i+"。".repeat(250)));
        ms.put(msg("assistant","")).put(msg("user","繼續"));
        JSONObject c=new JSONObject().put("roleId","r").put("messages",ms).put("pinnedMemory","藍色房間");
        input=RoleContext.build(role,new JSONObject(c.toString()));
        assert input.toString().contains("月光約定") && input.toString().contains("藍色房間");
        assert input.length()<=18 && input.getJSONObject(input.length()-1).getString("content").equals("繼續");
        JSONObject other=new JSONObject().put("roleId","r").put("messages",new JSONArray().put(msg("user","嗨")));
        String separate=RoleContext.build(role,other).toString();
        assert !separate.contains("月光") && !separate.contains("藍色") && !separate.contains("場景99");
        // 單一超長訊息不應被截斷，也不應產生連續兩則 user。
        String longInput="新".repeat(6100);
        JSONArray one=RoleContext.build(role,new JSONObject().put("roleId","r").put("messages",
            new JSONArray().put(msg("user","記住月光")).put(msg("assistant","好")).put(msg("user",longInput))));
        assert one.length()==2 && one.getJSONObject(1).getString("content").endsWith(longInput);
        assert one.getJSONObject(1).getString("content").contains("月光");
        JSONArray retry=new JSONArray().put(msg("user","不應記得的失敗輪次"))
            .put(msg("assistant","殘缺內容").put("status","生成失敗")).put(msg("user","新問題")).put(msg("assistant",""));
        JSONArray req=RoleContext.build(role,new JSONObject().put("roleId","r").put("messages",retry));
        assert req.length()==2 && req.getJSONObject(1).getString("content").equals("新問題");
        assert RoleContext.general(retry,"").length()==1;
        assert RoleContext.general(ms,"一般").length()<=21;
        JSONArray novel=new JSONArray().put(msg("assistant","懷錶藏在書櫃的第三格。"));
        for(int i=0;i<200;i++)novel.put(msg(i%2==0?"user":"assistant","記得這是第"+i+"個場景。".repeat(45)));
        novel.put(msg("user","懷錶放在哪裡？"));
        JSONObject story=new JSONObject().put("roleId","r").put("messages",novel);
        assert RoleContext.build(role,story).toString().contains("第三格");
        assert !RoleContext.build(role,story.put("autoExcerpts",false)).toString().contains("第三格");
        System.out.println("PASS topic recall over 202 messages and opt-out");
        int original = ms.toString().length();
        ms.remove(0);
        assert !RoleContext.build(role,c).toString().contains("月光");
        System.out.println("PASS memory, reload, edit, isolation; JSON chars "+original+" -> "+input.toString().length());
        JSONObject saved=new JSONObject().put("id","a").put("roleId","r").put("messages",novel);
        JSONObject settings=new JSONObject().put("compressionPrompt","測試壓縮提示詞").put("autoCompress",false);
        assert RoleContext.plan(saved,settings,false)==null;
        String before=novel.toString();
        RoleContext.Compression manual=RoleContext.plan(saved,settings,true);
        assert manual!=null && manual.save(new JSONObject(saved.toString()),"手動摘要");
        assert before.equals(novel.toString());
        settings.put("autoCompress",true);
        RoleContext.Compression plan=RoleContext.plan(saved,settings,false);
        assert plan!=null && plan.request.toString().contains("測試壓縮提示詞");
        assert plan.save(saved,"獨立的摘要");
        assert RoleContext.covered(saved)>0;
        assert RoleContext.conversation(saved,"","save").toString().contains("獨立的摘要");
        assert RoleContext.build(role,saved).toString().contains("獨立的摘要");
        assert RoleContext.covered(new JSONObject(saved.toString()).put("id","b"))==0;
        novel.getJSONObject(0).put("content","已改內容");
        assert RoleContext.covered(saved)==0 && !plan.save(saved,"不應寫入");
        System.out.println("PASS summary prompt, threshold, isolation, edit invalidation");
        JSONObject historyChat=new JSONObject().put("roleId","r").put("pinnedMemory","獨立筆記")
            .put("messages",new JSONArray().put(msg("user","舊問題")).put(msg("assistant","舊回覆")).put(msg("user","新問題")).put(msg("assistant","")));
        JSONObject off=new JSONObject().put("roleHistory",false).put("usePinned",false).put("generalHistory",false);
        String disabled=RoleContext.build(role,RoleContext.memoryView(historyChat,off)).toString();
        assert !disabled.contains("舊問題") && !disabled.contains("獨立筆記") && disabled.contains("新問題");
        historyChat.remove("roleId");
        assert RoleContext.conversation(RoleContext.memoryView(historyChat,off),"","").length()==1;
        String enabled=RoleContext.conversation(RoleContext.memoryView(historyChat,new JSONObject()),"","").toString();
        assert enabled.contains("獨立筆記") && enabled.contains("舊問題");
        System.out.println("PASS per-mode history and pinned memory toggles");
        HttpServer server=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
        server.createContext("/",x->{
            String k=x.getRequestHeaders().getFirst("Authorization").substring(7);
            auth.add(k);
            bodies.add(new String(x.getRequestBody().readAllBytes(),StandardCharsets.UTF_8));
            int status=k.equals("empty")?402:k.equals("limit")?429:k.equals("invalid")?401:k.equals("low")?403:200;
            String part="data: {\"choices\":[{\"delta\":{\"content\":\"ok\"}}]}\n\n";
            String err="data: {\"error\":{\"code\":\"insufficient_quota\"}}\n\n";
            String data=k.equals("low")?"insufficient_balance":k.equals("mid")?part+err:k.equals("sse")?err:
                    x.getRequestURI().getPath().endsWith("/models")?"{\"data\":[{\"id\":\"test\"}]}":part+"data: [DONE]\n\n";
            if (k.startsWith("json")) {
                x.getResponseHeaders().set("Content-Type","Application/JSON; charset=UTF-8");
                data=k.equals("jsonQuota")?"{\"error\":{\"code\":429}}":"{\"choices\":[{\"message\":{\"content\":\""+(k.equals("jsonEmpty")?"":"ok")+"\"}}]}";
            }
            if(k.equals("thinking")) data="data: {\"choices\":[{\"delta\":{\"reasoning_content\":\"begin\"}}]}\n\n"+err;
            if(x.getRequestURI().getPath().equals("/search")){
                if(k.equals("plan"))status=432;
                if(k.equals("paygo"))status=433;
                data="{\"results\":[{\"title\":\"測試\",\"content\":\"來源文字\",\"url\":\"https://example.org/\"},{\"url\":\"https://example.org/\"},{\"url\":\"javascript:bad\"}]}";
            }
            if(k.equals("retryGet") && auth.size()==1)status=502;
            if(k.equals("route") && !x.getRequestURI().getPath().equals("/v1/chat/completions"))status=404;
            if(k.equals("broken"))data=part;
            if(k.equals("redirect")){status=307;x.getResponseHeaders().set("Location","/other");}
            if(k.equals("down")) status=503;
            if(k.equals("forbidden")) status=403;
            byte[] bytes=data.getBytes(StandardCharsets.UTF_8);
            x.sendResponseHeaders(status,bytes.length);
            x.getResponseBody().write(bytes); x.close();
        });
        server.start();
        url="http://127.0.0.1:"+server.getAddress().getPort();
        try {
            String keys="limit\nempty,low,low；sse\nvalid";
            assert run(keys).equals("ok") && auth.equals(List.of("limit","empty","low","sse","valid")) : auth;
            assert new HashSet<>(bodies).size()==1 && bodies.get(0).contains("藍色房間");
            assert run(keys).equals("ok") && auth.equals(List.of("valid"));
            assert "medium".equals(new JSONObject(bodies.get(0)).getString("reasoning_effort"));
            assert new JSONObject(bodies.get(0)).getInt("max_tokens")==768;
            assert new JSONObject(bodies.get(0)).getDouble("temperature")==1.25 && new JSONObject(bodies.get(0)).getDouble("top_p")==0.82;
            assert KeyPool.delay("120")==120000 && KeyPool.delay(null)==60000;
            for(int i=0;i<22;i++)novel.put(msg("user","文".repeat(500)));
            assert RoleContext.general(novel,"","save").toString().length()<RoleContext.general(novel,"","full").toString().length();
            assert run("limit empty limit").equals("error:"+KeyPool.EMPTY) && auth.size()==2;
            assert run("limit empty").equals("error:"+KeyPool.EMPTY) && auth.isEmpty();
            System.out.println("PASS cooldown, output cap, context modes");
            assert run("invalid valid").startsWith("error") && auth.size()==1;
            assert run("mid valid").startsWith("error") && auth.size()==1;
            assert run("jsonQuota jsonOk").equals("ok") && auth.size()==2;
            assert run("jsonEmpty valid").startsWith("error:") && auth.size()==1;
            assert run("thinking valid").startsWith("error:") && auth.size()==1;
            assert run("down valid").startsWith("error:") && auth.size()==1;
            assert run("forbidden valid").startsWith("error:") && auth.size()==1;
            assert KeyPool.normalize("a，a；b\r\nc").equals("a\nb\nc");
            assert run("broken valid").startsWith("error:") && auth.size()==1;
            assert run("redirect valid").startsWith("error:") && auth.size()==1;
            String serverUrl=url;
            url=serverUrl+"/v1/chat/completions/";
            assert run("route").equals("ok");
            url=serverUrl+"/v1/models";
            assert run("route").equals("ok");
            auth.clear();
            CompletableFuture<Integer> retryGet=new CompletableFuture<>();
            ApiClient.listModels(url,"retryGet other",new ApiClient.ModelsListener(){
                public void onModels(JSONArray data){retryGet.complete(data.length());}
                public void onError(String s){retryGet.complete(-1);}
            });
            assert retryGet.get(5,TimeUnit.SECONDS)==1 && auth.equals(List.of("retryGet","retryGet"));
            System.out.println("PASS route normalization, GET reconnect, redirect rejection, incomplete SSE");
            url="http://127.0.0.1:99?secret=private_dummy";
            String problem=run("demo");
            assert problem.startsWith("error:") && !problem.contains("private_dummy");
            url=serverUrl;
            System.out.println("PASS JSON 429/empty, reasoning, 503, 403, delimiters, URL redaction");
            auth.clear();
            CompletableFuture<Integer> result=new CompletableFuture<>();
            ApiClient.listModels(url,"limit valid",new ApiClient.ModelsListener(){
                public void onModels(JSONArray data){result.complete(data.length());}
                public void onError(String s){result.complete(-1);}
            });
            assert result.get(5,TimeUnit.SECONDS)==1 && auth.equals(List.of("limit","valid"));
            auth.clear();bodies.clear();
            CompletableFuture<JSONArray> found=new CompletableFuture<>();
            ApiClient.searchAt(url,"plan paygo valid","搜尋詞",true,new ApiClient.SearchListener(){
                public void results(JSONArray items){found.complete(items);}
                public void error(String s){found.completeExceptionally(new Exception(s));}
            });
            JSONArray hits=found.get(5,TimeUnit.SECONDS);
            assert hits.length()==1 && hits.getJSONObject(0).getString("host").equals("example.org");
            assert auth.equals(List.of("plan","paygo","valid")) && new HashSet<>(bodies).size()==1;
            JSONObject search=new JSONObject(bodies.get(0));
            assert search.getString("query").equals("搜尋詞") && search.getString("topic").equals("news");
            assert !search.has("messages") && !search.has("api_key") && search.getString("search_depth").equals("basic");
            assert WebContext.requested("請上網查詢臺北天氣") && !WebContext.requested("不要上網搜尋");
            assert WebContext.relevant("臺北天氣",hits).length()==0;
            assert WebContext.relevant("測試",hits).length()==1;
            input=new JSONArray().put(msg("system","以 Markdown 作答")).put(msg("user","請上網搜尋測試"));
            WebContext.apply(input,WebContext.pack("Tavily","測試",hits,"save"));
            assert run("limit webSuccess").equals("ok") && auth.size()==2;
            assert new HashSet<>(bodies).size()==1 && bodies.get(0).contains("來源文字") && bodies.get(0).contains("example.org");
            System.out.println("PASS search evidence delivered to model, unchanged across key rotation");
            String sample="<rss><channel><item><title>A &amp; B</title><link>https://example.org/</link><description>摘要</description></item></channel></rss>";
            assert ApiClient.parseBing(sample).getJSONObject(0).getString("title").equals("A & B");
            assert ApiClient.parseBing(sample.replace("https:","javascript:")).length()==0;
            assert ApiClient.bingUrl("A&amp;測試",true).contains("A%26amp%3B");
            try{ApiClient.parseBing("<!DOCTYPE test>"+sample);throw new AssertionError();}catch(IllegalArgumentException ok){}
            if(args.length>0)System.out.println("Bing live sample parsed: "+ApiClient.parseBing(java.nio.file.Files.readString(java.nio.file.Path.of(args[0]))).length());
            System.out.println("PASS Tavily 432/433 rotation, privacy, result validation");
            System.out.println("PASS 429/402/403/SSE, unchanged body, sticky key, dedup, exhaustion, 401, partial output, models");
        } finally {server.stop(0);}
    }
}
