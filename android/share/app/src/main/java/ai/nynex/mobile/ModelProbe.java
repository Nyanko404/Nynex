package ai.nynex.mobile;
 
 import android.graphics.Bitmap;
 import android.graphics.Color;
 import android.util.Base64;
 import java.io.*;
 import java.net.HttpURLConnection;
 import java.nio.charset.StandardCharsets;
 import java.util.*;
 import org.json.*;
 
 // 僅送出內建樣本，每次檢查只使用一把 Key，不重試、不執行工具。
 final class ModelProbe {
     static final String[] kinds={"text","vision","tools","think"};
     static final String[] names={"文字請求","視覺請求","工具使用請求","思考請求"};
     static String image(String sequence){
         Bitmap bitmap=Bitmap.createBitmap(256,64,Bitmap.Config.ARGB_8888);
         android.graphics.Canvas canvas=new android.graphics.Canvas(bitmap);
         android.graphics.Paint pen=new android.graphics.Paint();
         int[] colors={Color.RED,Color.GREEN,Color.BLUE,Color.YELLOW};
         for(int i=0;i<4;i++){
             pen.setColor(colors["RGBY".indexOf(sequence.charAt(i))]);
             canvas.drawRect(i*64,0,i*64+64,64,pen);
         }
         ByteArrayOutputStream out=new ByteArrayOutputStream();
         bitmap.compress(Bitmap.CompressFormat.PNG,100,out);bitmap.recycle();
         return "data:image/png;base64,"+Base64.encodeToString(out.toByteArray(),Base64.NO_WRAP);
     }
     static JSONObject payload(String url,String model,int index,String expected)throws Exception{
         JSONObject user=new JSONObject().put("role","user").put("content","Reply with OK only.");
         JSONObject body=new JSONObject().put("model",model).put("messages",new JSONArray().put(user))
             .put("stream",false).put("max_tokens",index==3?192:96);
         Thinking.apply(body,url,model,index==3?"medium":"auto");
         if(index==1){
             user.put("content",new JSONArray()
              .put(new JSONObject().put("type","text").put("text","Read four stripes left to right. R=red, G=green, B=blue, Y=yellow. Return exactly four letters."))
              .put(new JSONObject().put("type","image_url").put("image_url",new JSONObject().put("url",image(expected)))));
         }else if(index==2){
             user.put("content","Call nynex_echo once with no arguments.");
             JSONObject fn=new JSONObject().put("name","nynex_echo").put("description","Test only")
                 .put("parameters",new JSONObject().put("type","object").put("properties",new JSONObject()));
             body.put("tools",new JSONArray().put(new JSONObject().put("type","function").put("function",fn)));
         }else if(index==3){
             user.put("content","Calculate 37*43-19. Return the final number only.");
             if(!body.has("reasoning_effort"))body.put("reasoning_effort","medium");
         }
         return body;
     }
     static boolean check(int kind,JSONObject data,String sequence){
         JSONArray choices=data.optJSONArray("choices");
         JSONObject first=choices==null?null:choices.optJSONObject(0);
         JSONObject msg=first==null?null:first.optJSONObject("message");
         if(msg==null)return false;
         String text=msg.isNull("content")?"":msg.optString("content").trim();
         if(kind==0)return !text.isEmpty();
         if(kind==1)return sequence.equals(text.toUpperCase(Locale.ROOT).replaceAll("[\\s,.-]",""));
         if(kind==2){
             JSONArray calls=msg.optJSONArray("tool_calls");
             JSONObject call=calls==null?null:calls.optJSONObject(0);
             JSONObject fn=call==null?null:call.optJSONObject("function");
             return fn!=null && "nynex_echo".equals(fn.optString("name"));
         }
         JSONObject usage=data.optJSONObject("usage");
         JSONObject details=usage==null?null:usage.optJSONObject("completion_tokens_details");
         return (!msg.isNull("reasoning_content")&&!msg.optString("reasoning_content").trim().isEmpty())||
             (!msg.isNull("reasoning")&&!msg.optString("reasoning").trim().isEmpty())||
             (details!=null&&details.optInt("reasoning_tokens")>0);
     }
     static String test(String url,String key,String model,int kind)throws Exception{
         String sequence="";
         java.security.SecureRandom random=new java.security.SecureRandom();
         while(sequence.length()<4){
             String next="RGBY".charAt(random.nextInt(4))+"";
             if(!sequence.endsWith(next))sequence+=next;
         }
         byte[] body=payload(url,model,kind,sequence).toString().getBytes(StandardCharsets.UTF_8);
         HttpURLConnection c=(HttpURLConnection)ApiClient.endpoint(url,"/chat/completions").openConnection();
         try{
             c.setRequestMethod("POST");c.setInstanceFollowRedirects(false);c.setDoOutput(true);
             c.setConnectTimeout(9000);c.setReadTimeout(25000);c.setFixedLengthStreamingMode(body.length);
             c.setRequestProperty("Authorization","Bearer "+key);c.setRequestProperty("Content-Type","application/json");
             try(OutputStream os=c.getOutputStream()){os.write(body);}
             int status=c.getResponseCode();
             if(status/100!=2){
                 String error=ApiClient.readAll(c.getErrorStream()).toLowerCase(Locale.ROOT);
                 String part=new String[]{"","image|vision","tool|function","reasoning_effort|thinking"}[kind];
                 if(kind>0&&(status==400||status==422)&&java.util.regex.Pattern.compile(part).matcher(error).find()&&
                     java.util.regex.Pattern.compile("not support|unsupported|does not accept|不支援").matcher(error).find())return "不支援此請求";
                 return "HTTP "+status;
             }
             return check(kind,new JSONObject(ApiClient.readAll(c.getInputStream())),sequence)?"通過":"無法確認";
         }finally{c.disconnect();}
     }
 }
 