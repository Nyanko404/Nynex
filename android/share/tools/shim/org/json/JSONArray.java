package org.json;
import java.util.*;
public class JSONArray{
  final ArrayList<Object> l=new ArrayList<>();
  public JSONArray(){}
  public JSONArray(String s)throws JSONException{Object o=new JSONTokener(s).nextValue();if(!(o instanceof JSONArray))throw new JSONException("not array");l.addAll(((JSONArray)o).l);}
  public JSONArray put(Object v){l.add(v);return this;}
  public JSONArray put(int v){return put((Object)v);}
  public JSONArray put(boolean v){return put((Object)v);}
  public Object remove(int i){return i>=0&&i<l.size()?l.remove(i):null;}
  public int length(){return l.size();}
  public Object opt(int i){return i>=0&&i<l.size()?l.get(i):null;}
  public String optString(int i){Object o=opt(i);return o==null?"":String.valueOf(o);}
  public JSONObject optJSONObject(int i){Object o=opt(i);return o instanceof JSONObject?(JSONObject)o:null;}
  public JSONObject getJSONObject(int i)throws JSONException{JSONObject o=optJSONObject(i);if(o==null)throw new JSONException("idx");return o;}
  static String q(String s){StringBuilder b=new StringBuilder("\"");for(char c:s.toCharArray()){if(c=='"'||c=='\\')b.append('\\').append(c);else if(c=='\n')b.append("\\n");else if(c<32)b.append(String.format("\\u%04x",(int)c));else b.append(c);}return b.append('"').toString();}
  static String v(Object o){return o instanceof String?q((String)o):String.valueOf(o);}
  public String toString(){StringBuilder b=new StringBuilder("[");for(int i=0;i<l.size();i++){if(i>0)b.append(',');b.append(v(l.get(i)));}return b.append(']').toString();}
}
