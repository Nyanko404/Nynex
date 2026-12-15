package org.json;
import java.util.*;
public class JSONObject{
  public static final Object NULL=new Object(){public String toString(){return "null";}};
  final LinkedHashMap<String,Object> m=new LinkedHashMap<>();
  public JSONObject(){}
  public JSONObject(String s)throws JSONException{Object o=new JSONTokener(s).nextValue();if(!(o instanceof JSONObject))throw new JSONException("not object");m.putAll(((JSONObject)o).m);}
  public JSONObject put(String k,Object v)throws JSONException{if(v==null)m.remove(k);else m.put(k,v);return this;}
  public JSONObject put(String k,int v)throws JSONException{return put(k,(Object)v);}
  public JSONObject put(String k,long v)throws JSONException{return put(k,(Object)v);}
  public JSONObject put(String k,boolean v)throws JSONException{return put(k,(Object)v);}
  public JSONObject put(String k,double v)throws JSONException{return put(k,(Object)v);}
  public java.util.Iterator<String> keys(){return new ArrayList<>(m.keySet()).iterator();}
  public Object remove(String k){return m.remove(k);}
  public Object opt(String k){return m.get(k);}
  public boolean has(String k){return m.containsKey(k);}
  public boolean isNull(String k){Object o=m.get(k);return o==null||o==NULL;}
  public String optString(String k){return optString(k,"");}
  public String optString(String k,String d){Object o=m.get(k);return o==null||o==NULL?d:String.valueOf(o);}
  public int optInt(String k){return optInt(k,0);}
  public int optInt(String k,int d){Object o=m.get(k);return o instanceof Number?((Number)o).intValue():d;}
  public boolean optBoolean(String k){Object o=m.get(k);return o instanceof Boolean&&(Boolean)o;}
  public JSONObject optJSONObject(String k){Object o=m.get(k);return o instanceof JSONObject?(JSONObject)o:null;}
  public JSONArray optJSONArray(String k){Object o=m.get(k);return o instanceof JSONArray?(JSONArray)o:null;}
  public JSONObject getJSONObject(String k)throws JSONException{JSONObject o=optJSONObject(k);if(o==null)throw new JSONException(k);return o;}
  public JSONArray getJSONArray(String k)throws JSONException{JSONArray o=optJSONArray(k);if(o==null)throw new JSONException(k);return o;}
  public String toString(){StringBuilder b=new StringBuilder("{");boolean f=true;for(Map.Entry<String,Object> e:m.entrySet()){if(!f)b.append(',');f=false;b.append(JSONArray.q(e.getKey())).append(':').append(JSONArray.v(e.getValue()));}return b.append('}').toString();}
}
