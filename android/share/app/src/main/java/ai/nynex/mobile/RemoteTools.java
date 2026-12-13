package ai.nynex.mobile;
 
 import java.net.*;
 import java.io.*;
 import java.nio.charset.StandardCharsets;
 import org.json.*;
 
 // Streamable HTTP，每次執行各自初始化；不自動重試會改變遠端狀態的呼叫。
 final class RemoteTools {
     private final URL url;
     private final String token;
     private String session,version;
     private int sequence;
     private long deadline;
     RemoteTools(String raw,String secret)throws Exception{
         URI uri=new URI(raw);
         if(!"https".equalsIgnoreCase(uri.getScheme())||uri.getHost()==null||uri.getUserInfo()!=null||uri.getQuery()!=null||uri.getFragment()!=null||secret.contains("\r")||secret.contains("\n"))
             throw new IOException("請使用無查詢參數的 HTTPS 網址");
         url=uri.toURL();token=secret;
     }
     static JSONObject read(InputStream stream,boolean sse,int id)throws Exception{
         ByteArrayOutputStream data=new ByteArrayOutputStream();
         StringBuilder event=new StringBuilder();
         int ch,count=0;
         while((ch=stream.read())!=-1){
             if(++count>1000000)throw new IOException();
             if(sse && ch=='\n'){
                 String line=data.toString("UTF-8").replace("\r","");data.reset();
                 if(line.startsWith("data:"))event.append(line.substring(5)).append('\n');
                 if(line.isEmpty()&&event.length()>0){
                     JSONObject packet=new JSONObject(event.toString());event.setLength(0);
                     if(packet.optInt("id",-1)==id)return packet.getJSONObject("result");
                 }
             }else data.write(ch);
         }
         if(!sse){
             JSONObject packet=new JSONObject(data.toString("UTF-8"));
             if(packet.optInt("id",-1)==id)return packet.getJSONObject("result");
         }
         throw new IOException();
     }
     private JSONObject post(String method,JSONObject params)throws Exception{
         boolean notice=method.startsWith("notifications/");
         JSONObject body=new JSONObject().put("jsonrpc","2.0").put("method",method).put("params",params);
         if(!notice)body.put("id",++sequence);
         byte[] bytes=body.toString().getBytes(StandardCharsets.UTF_8);
         if(System.nanoTime()>deadline)throw new IOException();
         HttpURLConnection c=(HttpURLConnection)url.openConnection();
         try{
             c.setConnectTimeout(10000);c.setReadTimeout(20000);c.setInstanceFollowRedirects(false);
             c.setRequestMethod("POST");c.setDoOutput(true);c.setFixedLengthStreamingMode(bytes.length);
             c.setRequestProperty("Content-Type","application/json");
             c.setRequestProperty("Accept","application/json, text/event-stream");
             if(!token.isEmpty())c.setRequestProperty("Authorization","Bearer "+token);
             if(session!=null)c.setRequestProperty("Mcp-Session-Id",session);
             if(version!=null)c.setRequestProperty("MCP-Protocol-Version",version);
             try(OutputStream out=c.getOutputStream()){out.write(bytes);}
             if(c.getResponseCode()/100!=2)throw new IOException();
             if(notice)return null;
             if(method.equals("initialize"))session=c.getHeaderField("Mcp-Session-Id");
             try(InputStream in=new BufferedInputStream(c.getInputStream())){
                 return read(in,String.valueOf(c.getContentType()).contains("text/event-stream"),sequence);
             }
         }finally{c.disconnect();}
     }
     private void init()throws Exception{
         deadline=System.nanoTime()+30000000000L;
         JSONObject init=post("initialize",new JSONObject().put("protocolVersion","2025-06-18")
             .put("capabilities",new JSONObject()).put("clientInfo",new JSONObject().put("name","Nynex").put("version","3.4.4")));
         version=init.getString("protocolVersion");
         if(!("2025-06-18".equals(version)||"2025-03-26".equals(version))||!init.getJSONObject("capabilities").has("tools"))throw new IOException();
         post("notifications/initialized",new JSONObject());
     }
     JSONArray list()throws Exception{
         init();
         JSONArray tools=new JSONArray();
         JSONObject params=new JSONObject();
         do{
             JSONObject page=post("tools/list",params);
             JSONArray items=page.getJSONArray("tools");
             for(int i=0;i<items.length()&&tools.length()<300;i++)tools.put(items.getJSONObject(i));
             if(page.isNull("nextCursor")||page.optString("nextCursor").isEmpty())break;
             params.put("cursor",page.getString("nextCursor"));
         }while(sequence<10 && tools.length()<300);
         return tools;
     }
     String call(String name,JSONObject args)throws Exception{
         init();
         JSONObject r=post("tools/call",new JSONObject().put("name",name).put("arguments",args));
         if(r.optBoolean("isError"))throw new IOException();
         StringBuilder text=new StringBuilder();
         JSONArray parts=r.optJSONArray("content");
         if(parts!=null)for(int i=0;i<parts.length();i++){
             JSONObject part=parts.optJSONObject(i);
             if(part!=null&&"text".equals(part.optString("type")))text.append(part.optString("text")).append('\n');
         }
         if(text.length()==0)text.append(r.optString("structuredContent","無文字結果"));
         return text.substring(0,Math.min(16000,text.length()));
     }
 }
 