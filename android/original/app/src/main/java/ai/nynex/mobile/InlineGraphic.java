package ai.nynex.mobile;

import android.graphics.*;
import android.util.Xml;
import com.caverock.androidsvg.SVG;
import org.json.*;
import org.xmlpull.v1.XmlPullParser;
import java.io.StringReader;
import java.util.Locale;

final class InlineGraphic {
    private static final int[] COLORS={0xffb64e65,0xff34787b,0xff6258aa,0xffb27122,0xff4277b2,0xff749646};
    final Bitmap image;
    final String description;
    InlineGraphic(Bitmap bitmap,String caption){image=bitmap;description=caption;}

    // 逐段檢查 XML 註解，仍拒絕 DTD、實體宣告和不完整的標記。
    private static boolean safeDeclarations(String code){
        int pos=0;
        while((pos=code.indexOf("<!",pos))>=0){
            if(!code.startsWith("<!--",pos))return false;
            int end=code.indexOf("--",pos+4);
            if(end<0 || !code.startsWith("-->",end))return false;
            pos=end+3;
        }
        return true;
    }

    static InlineGraphic parse(String language,String raw){
        return render(language,raw,900,false);
     }
     static void exportPng(String source,java.io.OutputStream stream)throws java.io.IOException{
         InlineGraphic rendered=render("svg",source,2048,true);
         if(rendered==null)throw new java.io.IOException();
         try{
             if(!rendered.image.compress(Bitmap.CompressFormat.PNG,100,stream))throw new java.io.IOException();
         }finally{rendered.image.recycle();}
     }
     private static InlineGraphic render(String language,String raw,int edge,boolean transparent){
         if(raw.length()>100000)return null;
        try{
            String code=raw.trim();
            if("chart".equalsIgnoreCase(language))return chart(new JSONObject(code));
            if(!code.startsWith("<svg") && !code.startsWith("<?xml") && !code.startsWith("<!--"))return null;
            // 僅允許靜態圖形，不執行指令、不載入外部來源或遞迴參照。
            if(!safeDeclarations(code) || code.indexOf("<?",code.startsWith("<?xml")?5:0)>=0)return null;
            XmlPullParser parser=Xml.newPullParser();
            parser.setInput(new StringReader(code));
            int count=0;
            for(int event=parser.next();event!=XmlPullParser.END_DOCUMENT;event=parser.next()){
                if(event!=XmlPullParser.START_TAG)continue;
                if(parser.getDepth()==1 && !"svg".equals(parser.getName()))return null;
                if(++count>500 || parser.getDepth()>20 || !parser.getName().matches("svg|g|path|line|polyline|polygon|rect|circle|ellipse|text|tspan|title|desc|defs|linearGradient|radialGradient|stop"))return null;
                for(int i=0;i<parser.getAttributeCount();i++){
                    String attr=parser.getAttributeName(i).toLowerCase(Locale.ROOT);
                    String val=parser.getAttributeValue(i).toLowerCase(Locale.ROOT);
                    if(attr.startsWith("on") || attr.endsWith("href") || val.contains("@import")
                        || (val.contains("url") && !val.matches("url\\(#[\\w-]+\\)")))return null;
                }
            }
            if(count==0)return null;
            SVG svg=SVG.getFromString(code);
            float ratio=svg.getDocumentAspectRatio();
            if(!(ratio>0) || !Float.isFinite(ratio))ratio=1.5f;
            if(svg.getDocumentViewBox()==null && svg.getDocumentWidth()>0 && svg.getDocumentHeight()>0)
                svg.setDocumentViewBox(0,0,svg.getDocumentWidth(),svg.getDocumentHeight());
            int width=Math.max(1,Math.round(Math.min(edge,edge*ratio)));
            int height=Math.max(1,Math.round(Math.min(edge,edge/ratio)));
            svg.setDocumentWidth(width);svg.setDocumentHeight(height);
            Bitmap bmp=Bitmap.createBitmap(width,height,Bitmap.Config.ARGB_8888);
            if(!transparent)bmp.eraseColor(Color.WHITE);
            svg.renderToCanvas(new Canvas(bmp));
            return new InlineGraphic(bmp,"SVG 圖片");
        }catch(Exception invalid){return null;}
    }

    private static InlineGraphic chart(JSONObject obj)throws JSONException{
        String type=obj.getString("type");
        JSONArray values=obj.getJSONArray("values"),labels=obj.getJSONArray("labels");
        int n=values.length();
        if(!type.matches("line|bar|pie") || n==0 || n>24 || labels.length()!=n)return null;
        boolean pie=type.equals("pie"),line=type.equals("line");
        double lo=0,hi=0,sum=0;
        StringBuilder caption=new StringBuilder(obj.optString("title","圖表"));
        for(int i=0;i<n;i++){
            double v=values.getDouble(i);
            if(!Double.isFinite(v) || Math.abs(v)>1e15 || (pie && v<0))return null;
            hi=Math.max(v,hi);lo=Math.min(v,lo);sum+=v;
            caption.append("\n").append(i+1).append("　").append(labels.getString(i)).append("　").append(values.get(i));
        }
        if(pie && sum<=0)return null;
        if(hi==lo)hi=1;
        Bitmap bmp=Bitmap.createBitmap(840,480,Bitmap.Config.ARGB_8888);
        Canvas c=new Canvas(bmp);
        c.drawColor(0xfffaf9f7);
        Paint p=new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setTextAlign(Paint.Align.CENTER);p.setTextSize(26);p.setStrokeWidth(5);
        float step=780f/n,zero=(float)(35+365*hi/(hi-lo)),angle=-90,prev=0;
        if(!pie){p.setColor(0xffbab8b6);c.drawLine(25,zero,815,zero,p);}
        for(int i=0;i<n;i++){
            double v=values.getDouble(i);
            float x=30+step*(i+.5f),y=(float)(35+365*(hi-v)/(hi-lo));
            p.setColor(COLORS[line?1:i%COLORS.length]);
            if(pie){
                float sweep=(float)(360*v/sum);
                c.drawArc(200,20,640,460,angle,sweep,true,p);
                double mid=Math.toRadians(angle+sweep/2);
                if(sweep>13){p.setColor(Color.WHITE);c.drawText(""+(i+1),420+(float)Math.cos(mid)*166,249+(float)Math.sin(mid)*166,p);}
                angle+=sweep;
            }else{
                if(line){
                    if(i>0)c.drawLine(x-step,prev,x,y,p);
                    c.drawCircle(x,y,9,p);prev=y;
                }else{
                    float half=Math.min(64,step*.33f);
                    c.drawRect(x-half,Math.min(y,zero),x+half,Math.max(y,zero),p);
                }
                p.setColor(0xff333333);c.drawText(""+(i+1),x,449,p);
            }
        }
        return new InlineGraphic(bmp,caption.toString());
    }
}
