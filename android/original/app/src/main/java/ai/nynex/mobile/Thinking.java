package ai.nynex.mobile;

import java.util.Arrays;
import java.util.Locale;
import java.net.URI;
import org.json.JSONObject;
import org.json.JSONException;

// 顯示和送出共用同一組能力判斷，未列入的模型不送額外參數。
final class Thinking {
    static String key(String id,String model){return "reason:"+id.length()+":"+id+":"+model;}
    private static String host(String url){
        try{return URI.create(url).getHost();}catch(Exception e){return "";}
    }
    private static String name(String model){return model.substring(model.lastIndexOf('/')+1).toLowerCase(Locale.ROOT);}
    static String[] supported(String url,String model){
        String m=name(model), h=host(url);
        String list="";
        if(m.matches("gpt-oss-(20b|120b)"))list=" low medium high";
        else if("api.groq.com".equals(h)&&m.equals("qwen3.8-27b"))list=" none low medium high";
        else if("api.deepseek.com".equals(h)&&m.matches("deepseek-v4(?:\\.\\d+)?-(flash|pro)"))list=" none low high max";
        else if("generativelanguage.googleapis.com".equals(h)&&m.matches("gemini-(2\\.5|3(?:\\.\\d+)?|4)-.*")&&!m.matches(".*(image|audio|tts|live).*"))list=" low medium high";
        else if(m.matches("gpt-5\\.[245](?:-\\d{4}-\\d\\d-\\d\\d)?"))list=" none low medium high xhigh";
        else if(m.matches("gpt-5\\.1(?:-\\d{4}-\\d\\d-\\d\\d)?"))list=" none low medium high";
        else if(m.matches("gpt-5(?:-mini|-nano)?(?:-\\d{4}-\\d\\d-\\d\\d)?"))list=" minimal low medium high";
        else if(m.matches("(o3|o3-mini|o4-mini)(?:-\\d{4}-\\d\\d-\\d\\d)?"))list=" low medium high";
        return ("auto"+list).split(" ");
    }
    private static final String[] PRESETS={"low","medium","high","xhigh","max","ultra"};
    static String[] levels(String url,String model){
        String[] nativeLevels=supported(url,model);
        return nativeLevels.length>1?PRESETS:nativeLevels;
    }
    // Nynex 的高階檔位使用模型可接受的最高強度，另調整回覆上限，不重送訊息。
    static String nativeValue(String[] available,String value){
        if(Arrays.asList(available).contains(value))return value;
        if(available.length==1||!Arrays.asList(PRESETS).contains(value))return "auto";
        return "medium".equals(value)?"high":available[available.length-1];
    }
    static int limit(int base,String value,String mapped){
        if("auto".equals(mapped))return base;
        if("medium".equals(value)&&"high".equals(mapped))return Math.round(base*.85f);
        if("xhigh".equals(value))return Math.round(base*1.5f);
        if("max".equals(value))return base*2;
        if("ultra".equals(value))return base*3;
        return base;
    }
    static String label(String level){
        switch(level){
            case "none":return "預設";
            case "minimal":return "極低";
            case "low":return "輕度";
            case "medium":return "中";
            case "high":return "高";
            case "xhigh":return "極高";
            case "max":return "Max";
            case "ultra":return "Ultra";
            default:return "預設";
        }
    }
    static void apply(JSONObject body,String url,String model,String value)throws JSONException{
        boolean openAI=name(model).matches("(gpt-5|o[34]).*");
        String mapped=nativeValue(supported(url,model),value);
        if(body.has("max_tokens")){
            int cap=limit(body.getInt("max_tokens"),value,mapped);
            body.remove("max_tokens");
            body.put(openAI?"max_completion_tokens":"max_tokens",cap);
        }
        if("auto".equals(mapped))return;
        value=mapped;
        boolean deep="api.deepseek.com".equals(host(url));
        if(deep)body.put("thinking",new JSONObject().put("type","none".equals(value)?"disabled":"enabled"));
        if(!deep||!"none".equals(value))body.put("reasoning_effort",value);
        if(openAI||deep){body.remove("temperature");body.remove("top_p");}
    }
}
