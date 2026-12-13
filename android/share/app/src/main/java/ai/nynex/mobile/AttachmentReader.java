package ai.nynex.mobile;

import android.content.*;
import android.graphics.*;
import android.graphics.pdf.PdfRenderer;
import android.net.Uri;
import android.os.*;
import android.util.Xml;
import java.io.*;
import java.nio.charset.*;
import java.util.*;
import java.util.concurrent.TimeUnit;
import java.util.zip.*;
import org.xmlpull.v1.XmlPullParser;
import com.google.android.gms.tasks.Tasks;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.*;
import com.google.mlkit.vision.text.chinese.ChineseTextRecognizerOptions;

// 附件不寫入公用目錄。解壓、縮圖、辨識皆在背景執行緒進行。
final class AttachmentReader implements AutoCloseable {
    private TextRecognizer ocr;
    private final ContentResolver resolver;
    private static final int MAX=20*1024*1024;
    AttachmentReader(Context context){resolver=context.getContentResolver();}
    public void close(){if(ocr!=null)ocr.close();}
    static final class Result {
        final String name,body;
        String image,warning="";
        Result(String name,String text){this.name=name;body=text.trim();}
    }
    private String recognize(Bitmap bmp)throws Exception{
        if(ocr==null)ocr=TextRecognition.getClient(new ChineseTextRecognizerOptions.Builder().build());
        return Tasks.await(ocr.process(InputImage.fromBitmap(bmp,0)),45,TimeUnit.SECONDS).getText().trim();
    }
    static byte[] bytes(InputStream in,int max)throws IOException{
        if(in==null)throw new IOException("無法開啟檔案");
        ByteArrayOutputStream out=new ByteArrayOutputStream();
        byte[] chunk=new byte[16384];
        int n;
        while((n=in.read(chunk))!=-1){
            if(out.size()+n>max)throw new IOException("超過檔案或解壓大小限制");
            out.write(chunk,0,n);
        }
        return out.toByteArray();
    }
    static String decode(byte[] raw)throws Exception{
        Charset enc=StandardCharsets.UTF_8;
        if(raw.length>=2 && ((raw[0]==-1 && raw[1]==-2)||(raw[0]==-2 && raw[1]==-1)))enc=StandardCharsets.UTF_16;
        String value;
        try{value=enc.newDecoder().decode(java.nio.ByteBuffer.wrap(raw)).toString();}
        catch(CharacterCodingException bad){value=Charset.forName("Big5").newDecoder().decode(java.nio.ByteBuffer.wrap(raw)).toString();}
        if(value.indexOf(0)>=0)throw new IOException("不支援此二進位檔案");
        return value.replace("\ufeff","").trim();
    }
    static String office(byte[] data)throws Exception{
        // 不解壓到磁碟，限制所有項目的總大小，先讀取試算表的共用字串。
        TreeMap<String,byte[]> parts=new TreeMap<>();
        int remaining=32*1024*1024,count=0;
        try(ZipInputStream zip=new ZipInputStream(new ByteArrayInputStream(data))){
            ZipEntry e;
            while((e=zip.getNextEntry())!=null){
                if(++count>1500)throw new IOException("文件項目過多");
                String n=e.getName();
                byte[] dataPart=bytes(zip,remaining);
                remaining-=dataPart.length;
                if(n.matches("word/document.xml|ppt/slides/slide[0-9]+\\.xml|xl/worksheets/sheet[0-9]+\\.xml|xl/sharedStrings.xml|content.xml")){
                    if(dataPart.length>8000000)throw new IOException("文件單頁過大");
                    parts.put(n,dataPart);
                }
            }
        }
        List<String> order=new ArrayList<>(parts.keySet());
        order.sort(Comparator.comparingInt(k->k.equals("xl/sharedStrings.xml")?-1:k.matches(".*\\d+\\.xml")?Integer.parseInt(k.replaceAll("\\D","")):0));
        List<String> strings=new ArrayList<>();
        StringBuilder result=new StringBuilder();
        for(String name:order){
            byte[] xml=parts.get(name);
            if(new String(xml,StandardCharsets.UTF_8).toLowerCase(Locale.ROOT).contains("<!doctype"))throw new IOException("不支援外部定義");
            XmlPullParser parser=Xml.newPullParser();
            parser.setInput(new ByteArrayInputStream(xml),null);
            boolean shared=name.equals("xl/sharedStrings.xml"),index=false;
            StringBuilder entry=new StringBuilder();
            int depth=0;
            for(int ev=parser.next();ev!=XmlPullParser.END_DOCUMENT;ev=parser.next()){
                String tag=parser.getName();
                if(ev==XmlPullParser.START_TAG){
                    if(parser.getDepth()>120)throw new IOException("文件層級過多");
                    if("c".equals(tag))index="s".equals(parser.getAttributeValue(null,"t"));
                    if("si".equals(tag))entry.setLength(0);
                    if("t".equals(tag)||"v".equals(tag)||("p".equals(tag)&&name.equals("content.xml")))depth++;
                    if("tab".equals(tag))result.append('\t');
                    if("br".equals(tag))result.append('\n');
                }else if(ev==XmlPullParser.TEXT && depth>0){
                    String txt=parser.getText();
                    if(shared)entry.append(txt);
                    else if(index && txt.matches("\\d+"))result.append(strings.get(Integer.parseInt(txt)));
                    else result.append(txt);
                }else if(ev==XmlPullParser.END_TAG){
                    if("t".equals(tag)||"v".equals(tag)||("p".equals(tag)&&name.equals("content.xml")))depth--;
                    if("si".equals(tag)){if(strings.size()>100000)throw new IOException("表格過大");strings.add(entry.toString());}
                    if("p".equals(tag)||"row".equals(tag))result.append('\n');
                    if("c".equals(tag)){result.append('\t');index=false;}
                }
                if(result.length()>80000)return result.toString();
            }
            result.append('\n');
        }
        return result.toString().trim();
    }
    Result read(Uri uri,String name)throws Exception{
        String n=name.toLowerCase(Locale.ROOT);
        String mime=resolver.getType(uri);
        if(n.endsWith(".pdf")||"application/pdf".equals(mime))return pdf(uri,name);
        byte[] raw;
        try(InputStream in=resolver.openInputStream(uri)){raw=bytes(in,MAX);}
        if(n.matches(".*\\.(docx|xlsx|pptx|odt)") || (raw.length>2 && raw[0]=='P' && raw[1]=='K'))
            return new Result(name,office(raw));
        if((mime!=null && mime.startsWith("image/") && !mime.contains("svg"))||n.matches(".*\\.(png|jpe?g|bmp|webp|gif|heic|avif)")){
            Bitmap bmp;
            if(Build.VERSION.SDK_INT>=28){
                bmp=ImageDecoder.decodeBitmap(ImageDecoder.createSource(java.nio.ByteBuffer.wrap(raw)),(decoder,info,src)->{
                    decoder.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE);
                    int w=info.getSize().getWidth(),h=info.getSize().getHeight();
                    float ratio=Math.min(1f,2048f/Math.max(w,h));
                    decoder.setTargetSize(Math.max(1,Math.round(w*ratio)),Math.max(1,Math.round(h*ratio)));
                });
            }else{
                BitmapFactory.Options opts=new BitmapFactory.Options();opts.inJustDecodeBounds=true;
                BitmapFactory.decodeByteArray(raw,0,raw.length,opts);
                opts.inSampleSize=1;
                while(Math.max(opts.outWidth,opts.outHeight)/opts.inSampleSize>2048)opts.inSampleSize*=2;
                opts.inJustDecodeBounds=false;bmp=BitmapFactory.decodeByteArray(raw,0,raw.length,opts);
            }
            if(bmp==null)throw new IOException("圖片解碼失敗");
            try{
                String text="";
                try{text=recognize(bmp);}catch(Exception|LinkageError ignored){}
                Result item=new Result(name,text);
                float ratio=Math.min(1f,1280f/Math.max(bmp.getWidth(),bmp.getHeight()));
                Bitmap scaled=Bitmap.createScaledBitmap(bmp,Math.max(1,Math.round(bmp.getWidth()*ratio)),Math.max(1,Math.round(bmp.getHeight()*ratio)),true);
                ByteArrayOutputStream stream=new ByteArrayOutputStream();
                scaled.compress(Bitmap.CompressFormat.JPEG,82,stream);
                if(scaled!=bmp)scaled.recycle();
                item.image="data:image/jpeg;base64,"+android.util.Base64.encodeToString(stream.toByteArray(),android.util.Base64.NO_WRAP);
                if(text.isEmpty())item.warning="未辨識出文字，需使用支援圖片的模型。";
                return item;
            }finally{bmp.recycle();}
        }
        if(raw.length>2000000)throw new IOException("純文字檔超過 2 MB");
        return new Result(name,decode(raw));
    }
    private Result pdf(Uri uri,String name)throws Exception{
        StringBuilder out=new StringBuilder();
        int pages,used=0,empty=0;
        try(ParcelFileDescriptor fd=resolver.openFileDescriptor(uri,"r")){
            if(fd==null || fd.getStatSize()>MAX)throw new IOException("PDF 無法開啟或超過 20 MB");
            try(PdfRenderer renderer=new PdfRenderer(fd)){
                pages=renderer.getPageCount();
                for(int i=0;i<Math.min(pages,20)&&out.length()<16000;i++){
                    if(Thread.currentThread().isInterrupted())throw new InterruptedException();
                    try(PdfRenderer.Page page=renderer.openPage(i)){
                        StringBuilder text=new StringBuilder();
                        if(Build.VERSION.SDK_INT>=35){
                            for(android.graphics.pdf.content.PdfPageTextContent block:page.getTextContents())text.append(block.getText()).append('\n');
                        }
                        if(text.toString().trim().isEmpty()){
                            float ratio=1800f/Math.max(1,Math.max(page.getWidth(),page.getHeight()));
                            Bitmap bitmap=Bitmap.createBitmap(Math.max(1,Math.round(page.getWidth()*ratio)),Math.max(1,Math.round(page.getHeight()*ratio)),Bitmap.Config.ARGB_8888);
                            try{
                                bitmap.eraseColor(Color.WHITE);
                                page.render(bitmap,null,null,PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);
                                text.append(recognize(bitmap));
                            }finally{bitmap.recycle();}
                        }
                        used++;
                        if(text.toString().trim().isEmpty()){empty++;continue;}
                        out.append("\n第 ").append(i+1).append(" 頁\n").append(text);
                    }
                }
            }
        }
        Result item=new Result(name,out.toString());
        item.warning="已處理 "+used+" / "+pages+" 頁"+(empty>0?"，其中 "+empty+" 頁未辨識出文字":"");
        return item;
    }
}
