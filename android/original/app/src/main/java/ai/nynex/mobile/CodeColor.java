package ai.nynex.mobile;
 
 import android.text.SpannableStringBuilder;
 import android.text.Spanned;
 import android.text.style.ForegroundColorSpan;
 import java.util.*;
 import java.util.regex.*;
 
 final class CodeColor {
     private static final int KEY=0,TYPE=1,FUNC=2,STR=3,NUM=4,COMMENT=5,LIB=6,META=7;
     private static final int[] NIGHT={0xffda9cfc,0xff79c6ff,0xffffdb87,0xffffad8d,0xffb2df91,0xff8dbd97,0xff66daca,0xff94baff};
     private static final int[] DAY={0xff8536a3,0xff005ea8,0xff8c4c00,0xffa63720,0xff426914,0xff44734d,0xff007268,0xff345ab0};
     private static Set<String> words(String list){return new HashSet<>(Arrays.asList(list.split(" ")));}
     private static final Set<String> KEYWORDS=words("if else elif while for do switch case break continue return try catch throw finally async await yield default pass raise in as with from import export using package namespace new delete extends implements instanceof is not and or of except lambda match when then end fi echo done use impl where pub mut unless begin foreach function def fn fun class struct enum interface typedef template typename operator override virtual this super self include require select where join on insert into values update set group by order asc desc having distinct inner outer left right create table union all limit offset like between");
     private static final Set<String> TYPES=words("int float double char bool boolean void long short unsigned signed const static public private protected final abstract type let var val auto string String byte size_t wchar_t uint usize i32 i64 f32 f64 Int Double Boolean Float Long Char Unit Any Object char16_t constexpr inline extern volatile register mutable readonly dynamic str number");
     private static final Set<String> BUILTINS=words("std cout cin cerr endl vector map set list dict tuple range len print println printf scanf console log document window System out Math Array Promise JSON");
     private static final Set<String> LITERALS=words("true false null nullptr nil None True False undefined NaN Infinity");
     private static final Pattern NUMBER=Pattern.compile("(?:0[xX][0-9A-Fa-f_]+|0[bB][01_]+|[0-9][0-9_]*(?:\\.[0-9_]*)?(?:[eE][+-]?[0-9]+)?)[fFlLuU]*");
     private static int after(String s,int start,String end){
         int pos=s.indexOf(end,start);
         return pos<0?s.length():pos+end.length();
     }
     private static int next(String s,int i){
         while(i<s.length()&&Character.isWhitespace(s.charAt(i)))i++;
         return i;
     }
     // 只掃描一次，字串與註解完整消耗後才判讀下一個詞，避免顏色互相覆蓋。
     static SpannableStringBuilder paint(String s,String language,boolean light){
         SpannableStringBuilder out=new SpannableStringBuilder(s);
         if(s.length()>60000)return out;
         int[] colors=light?DAY:NIGHT;
         String lang=language==null?"":language.toLowerCase(Locale.ROOT);
         if(lang.matches("txt|text|plaintext"))return out;
         boolean hash=lang.matches("python|py|ruby|rb|sh|shell|bash|zsh|ps1|powershell|yaml|yml|r|perl|toml|gdscript|gd");
         boolean sql=lang.matches("sql|mysql|sqlite|postgresql|plsql");
         boolean xml=lang.matches("svg|html|xml|xhtml")||s.trim().startsWith("<svg");
         boolean python=lang.matches("py|python"),tag=false,header=false;
         Matcher numeric=NUMBER.matcher(s);
         int n=s.length(),spans=0;
         for(int i=0;i<n && spans<8000;){
             int start=i,color=-1;
             char c=s.charAt(i++);
             if(c=='\n')header=false;
             if(Character.isWhitespace(c))continue;
             if(xml&&s.startsWith("<!--",start)){
                 i=after(s,start+4,"-->");color=COMMENT;
             }else if(xml&&c=='<'){
                 tag=true;continue;
             }else if(xml&&c=='>'){
                 tag=false;continue;
             }else if(xml&&!tag)continue;
             else if(!xml&&((hash&&c=='#')||((sql||lang.equals("lua"))&&s.startsWith("--",start))||(!hash&&!sql&&s.startsWith("//",start)))){
                 i=after(s,i,"\n");color=COMMENT;header=false;
             }else if(!xml&&!hash&&s.startsWith("/*",start)){
                 i=after(s,i+1,"*/");color=COMMENT;
             }else if(c=='#'&&!hash&&!xml){
                 i=next(s,i);
                 while(i<n&&Character.isLetter(s.charAt(i)))i++;
                 header=s.substring(start,i).endsWith("include");color=META;
             }else if(header&&c=='<'){
                 while(i<n&&s.charAt(i)!='\n'&&s.charAt(i)!='>')i++;
                 if(i<n&&s.charAt(i)=='>')i++;
                 header=false;color=STR;
             }else if(c=='"'||c=='\''||c==96){
                 if(python&&i+1<n&&s.charAt(i)==c&&s.charAt(i+1)==c){
                     i=after(s,i+2,s.substring(start,i+2));
                 }else while(i<n){
                     char v=s.charAt(i++);
                     if(v=='\\'&&i<n)i++;
                     else if(v==c||(v=='\n'&&c!=96))break;
                 }
                 int following=next(s,i);
                 color=following<n&&s.charAt(following)==':'&&c=='"'?TYPE:STR;
             }else if(c>='0'&&c<='9'&&numeric.region(start,n).lookingAt()){
                 i=numeric.end();color=NUM;
             }else if(Character.isJavaIdentifierStart(c)){
                 while(i<n&&Character.isJavaIdentifierPart(s.charAt(i)))i++;
                 String word=s.substring(start,i);
                 if(sql)word=word.toLowerCase(Locale.ROOT);
                 int following=next(s,i);
                 if(xml)color=following<n&&s.charAt(following)=='='?LIB:TYPE;
                 else if(TYPES.contains(word))color=TYPE;
                 else if(LITERALS.contains(word))color=NUM;
                 else if(BUILTINS.contains(word)&&!sql)color=LIB;
                 else if(KEYWORDS.contains(word))color=KEY;
                 else if(following<n&&s.charAt(following)=='(')color=FUNC;
                 else if(Character.isUpperCase(c))color=LIB;
             }
             if(color>=0){
                 out.setSpan(new ForegroundColorSpan(colors[color]),start,i,Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
                 spans++;
             }
         }
         return out;
     }
 }
 