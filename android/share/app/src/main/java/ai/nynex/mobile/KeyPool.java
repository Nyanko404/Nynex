package ai.nynex.mobile;

import java.util.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

final class KeyPool {
    // 只記錄金鑰組的摘要與索引，避免跨端點借用金鑰。
    private static final Map<String,Integer> cursors = new LinkedHashMap<>();
    final List<String> keys;
    private final String id;
    private final List<Integer> order=new ArrayList<>();
    private static final Map<String,long[]> paused=new HashMap<>();

    static String normalize(String raw) {
        LinkedHashSet<String> unique = new LinkedHashSet<>();
        if (raw != null) for (String key : raw.split("[\\s,;，；]+"))
            if (!key.isEmpty()) unique.add(key);
        return String.join("\n", unique);
    }

    KeyPool(String url, String raw) throws Exception {
        String clean = normalize(raw);
        String[] all=clean.split("\n");
        keys=new ArrayList<>();
        id = Base64.getEncoder().encodeToString(MessageDigest.getInstance("SHA-256")
                .digest((url + "\n" + clean).getBytes(StandardCharsets.UTF_8)));
        synchronized(cursors){
            if(!cursors.containsKey(id) && cursors.size()>=128){
                String oldest=cursors.keySet().iterator().next();
                cursors.remove(oldest);
                paused.remove(oldest);
            }
            int start=cursors.computeIfAbsent(id,k->0);
            long[] until=paused.computeIfAbsent(id,k->new long[all.length]);
            for(int i=0;i<all.length;i++){
                int index=(start+i)%all.length;
                if(until[index]>System.currentTimeMillis())continue;
                keys.add(all[index]);
                order.add(index);
            }
        }
    }

    String key(int attempt){return keys.get(attempt);}

    // 尊重伺服器指定的秒數或 HTTP 日期。未提供時暫停一分鐘。
    static long delay(String header){
        if(header!=null){
            try{return Math.max(1000,Math.min(31536000L,Long.parseLong(header.trim()))*1000);}
            catch(NumberFormatException ignored){
                try{return Math.max(1000,java.time.ZonedDateTime.parse(header.trim(),
                    java.time.format.DateTimeFormatter.RFC_1123_DATE_TIME).toInstant().toEpochMilli()-System.currentTimeMillis());}
                catch(RuntimeException invalid){ /* 採用預設值 */ }
            }
        }
        return 60000;
    }

    boolean advance(int attempt,String retryAfter){
        synchronized(cursors){
            long[] until=paused.get(id);
            if(until!=null){
                int current=order.get(attempt);
                until[current]=Math.max(until[current],System.currentTimeMillis()+delay(retryAfter));
                cursors.put(id,(current+1)%until.length);
            }
        }
        return attempt+1<keys.size();
    }

    static boolean limited(int status, String detail) {
        if (status == 429 || status == 402) return true;
        if (status >= 500 || status==401 || (status>=300 && status<400)) return false;
        String s = detail.toLowerCase(Locale.ROOT).replace('_',' ').replace('-',' ');
        return s.matches("(?s).*\"(?:code|status)\"\\s*:\\s*\"?(?:402|429)\\b.*") || s.contains("insufficient quota") || s.contains("quota exceeded")
                || s.contains("exceeded your current quota") || s.contains("quota exhausted")
                || s.contains("resource exhausted") || s.contains("insufficient balance")
                || s.contains("insufficient credits") || s.contains("credit balance is too low")
                || s.contains("rate limit exceeded") || s.contains("billing hard limit reached")
                || s.contains("額度不足") || s.contains("余额不足") || s.contains("餘額不足");
    }

    static final String EMPTY = "這組 Key 都已達用量或速率限制，請稍後再試或補充額度。";
}
