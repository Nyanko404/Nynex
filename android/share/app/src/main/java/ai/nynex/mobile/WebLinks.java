package ai.nynex.mobile;
 
 import android.content.Context;
 import android.content.Intent;
 import android.net.Uri;
 import android.text.SpannableStringBuilder;
 import android.text.Spanned;
 import android.text.style.TypefaceSpan;
 import android.text.style.URLSpan;
 import android.text.util.Linkify;
 import android.view.View;
 import android.widget.TextView;
 import android.widget.Toast;
 import java.util.regex.Matcher;
 import java.util.regex.Pattern;
 
 final class WebLinks {
     private static final Pattern RAW=Pattern.compile("(?i)https?://[^\\s<>\"，。！？；、：「」『』【】（）]+");
     static boolean valid(String value){
         if(value==null || value.indexOf('\\')>=0 || value.matches("(?s).*\\p{Cntrl}.*"))return false;
         Uri u=Uri.parse(value);
         return ("https".equalsIgnoreCase(u.getScheme())||"http".equalsIgnoreCase(u.getScheme()))
             && u.getHost()!=null && !u.getHost().isEmpty() && u.getUserInfo()==null
             && !u.getHost().matches(".*\\s.*");
     }
     static void open(Context context,String url){
         if(!valid(url)){Toast.makeText(context,"無效的網頁連結",Toast.LENGTH_SHORT).show();return;}
         Intent intent=new Intent(Intent.ACTION_VIEW,Uri.parse(url).normalizeScheme()).addCategory(Intent.CATEGORY_BROWSABLE);
         // 直接啟動，避免套件可見性限制誤判 Chrome 未安裝。
         for(String pkg:new String[]{"com.android.chrome",null}){
             try{context.startActivity(intent.setPackage(pkg));return;}
             catch(android.content.ActivityNotFoundException|SecurityException ignored){}
         }
         Toast.makeText(context,"找不到可開啟網頁的瀏覽器",Toast.LENGTH_SHORT).show();
     }
     static final class WebSpan extends URLSpan {
         WebSpan(String url){super(url);}
         @Override public void onClick(View view){open(view.getContext(),getURL());}
     }
     private static void add(SpannableStringBuilder out,int start,int end,String url){
         if(end<=start || !valid(url) || out.getSpans(start,end,URLSpan.class).length>0
             ||out.getSpans(start,end,TypefaceSpan.class).length>0)return;
         out.setSpan(new WebSpan(url),start,end,Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
     }
     static void bind(TextView view,CharSequence content){
         SpannableStringBuilder out=new SpannableStringBuilder(content);
         Matcher match=RAW.matcher(content);
         while(match.find()){
             int end=match.end();
             while(end>match.start() && ".,;!?']".indexOf(content.charAt(end-1))>=0)end--;
             if(end>match.start() && content.charAt(end-1)==')' && !match.group().contains("("))end--;
             add(out,match.start(),end,content.subSequence(match.start(),end).toString());
         }
         // 在副本辨識裸網域，避免 Linkify 移除同段既有的 Markdown 連結。
         SpannableStringBuilder copy=new SpannableStringBuilder(content.toString());
         Linkify.addLinks(copy,Linkify.WEB_URLS);
         for(URLSpan span:copy.getSpans(0,copy.length(),URLSpan.class)){
             int start=copy.getSpanStart(span),end=copy.getSpanEnd(span);
             if(start>0 && "/@".indexOf(copy.charAt(start-1))>=0)continue;
             add(out,start,end,span.getURL());
         }
         boolean linked=out.getSpans(0,out.length(),WebSpan.class).length>0;
         view.setTextIsSelectable(!linked);
         if(linked)view.setMovementMethod(android.text.method.LinkMovementMethod.getInstance());
         view.setLinksClickable(true);
         view.setText(out,TextView.BufferType.SPANNABLE);
     }
 }
 