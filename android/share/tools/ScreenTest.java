package ai.nynex.mobile;

import android.view.*;
import android.widget.*;
import android.graphics.*;
import android.content.res.Configuration;
import org.json.*;
import org.junit.*;
import org.junit.runner.RunWith;
import org.robolectric.*;
import org.robolectric.annotation.*;
import java.lang.reflect.*;
import java.io.*;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk={34,35},qualifiers="zh-rTW-w390dp-h844dp-mdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public class ScreenTest {
 MainActivity a;
 View root;
 Object field(String key) throws Exception {
   Field f=MainActivity.class.getDeclaredField(key); f.setAccessible(true);return f.get(a);
 }
 Object query(String key,Object... args) throws Exception {
   for(Method m:MainActivity.class.getDeclaredMethods()) if(m.getName().equals(key)&&m.getParameterCount()==args.length) {
     m.setAccessible(true); return m.invoke(a,args);
   }
   throw new AssertionError(key);
 }
 void call(String key,Object... args) throws Exception {
   for (Method m:MainActivity.class.getDeclaredMethods()) if(m.getName().equals(key)&&m.getParameterCount()==args.length) {
     m.setAccessible(true);m.invoke(a,args);return;
   }
   fail(key);
 }
 int w=390,h=844; int clips;
 View lookup(View v,String value){
   if(v instanceof SeekBar && value.equals("slider"))return v;
   if(v instanceof TextView && ((TextView)v).getText().toString().contains(value))return v;
   if(v instanceof ViewGroup)for(int i=0;i<((ViewGroup)v).getChildCount();i++){
     View result=lookup(((ViewGroup)v).getChildAt(i),value);if(result!=null)return result;
   }
   return null;
 }
 void draw(String name) throws Exception {
   drain();
   root.measure(View.MeasureSpec.makeMeasureSpec(w,1073741824),View.MeasureSpec.makeMeasureSpec(h,1073741824));
   root.layout(0,0,w,h);
   ((View)field("body")).setAlpha(1);((View)field("body")).setTranslationY(0);
   Bitmap b=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);
   root.draw(new Canvas(b));
   try(FileOutputStream f=new FileOutputStream((android.os.Build.VERSION.SDK_INT==35?"api35-":"")+name+".png")) {b.compress(Bitmap.CompressFormat.PNG,100,f);}
 }
 void drain(){Shadows.shadowOf(android.os.Looper.getMainLooper()).idle();}
 @Before public void init()throws Exception{
   a=Robolectric.buildActivity(MainActivity.class).setup().get();
   root=(View)field("root");
 }
 @Test public void spacing()throws Exception{
    AppStorage store=(AppStorage)field("storage");
    for(String skin:new String[]{"native","pixel","sakura"}){
        store.settings().put("appearance",skin);
        for(int width:new int[]{320,360,390,412,720}){
            w=width;h=w==720?280:700;
            store.settings().put("fontScale",w<=360?1.5:1.0);
            call("showHome");draw("spacing-"+skin+"-"+w);
            View track=root.findViewWithTag("mode-track"),privacy=root.findViewWithTag("temporary-action");
            int[] x=new int[2],y=new int[2];track.getLocationOnScreen(x);privacy.getLocationOnScreen(y);
            assertTrue("gap "+w,y[0]-x[0]-track.getWidth()>=6);
            assertEquals(48,privacy.getWidth());assertEquals(48,privacy.getHeight());
            assertEquals(1,tab("角色").getLineCount());assertEquals(1,tab("對話").getLineCount());
            for(String title:new String[]{"對話","角色"}){
                TextView label=tab(title);
                assertTrue(skin+" "+w+" "+title,label.getWidth()-label.getPaint().measureText(title)>=(skin.equals("pixel")?19:11));
            }
            inspect(root,"spacing "+w);
        }
    }
 }
 @Test public void compactSend()throws Exception{
    AppStorage store=(AppStorage)field("storage");
    store.settings().put("defaultModel","qwen3.8-27b");
    for(String skin:new String[]{"native","pixel","sakura"}){
        store.settings().put("appearance",skin);call("showHome");
        EditText input=(EditText)field("composer");input.setText("幫我查詢最新資料");
        Shadows.shadowOf(android.os.Looper.getMainLooper()).idleFor(320,java.util.concurrent.TimeUnit.MILLISECONDS);
        draw("send-"+skin);inspect(root,"send-"+skin);
        ImageButton send=(ImageButton)field("sendButton");
        assertEquals(48,send.getWidth());assertEquals(48,send.getHeight());
        assertEquals(22,send.getWidth()-send.getPaddingLeft()-send.getPaddingRight());
        assertEquals(34,((android.graphics.drawable.LayerDrawable)send.getBackground()).getDrawable(0)
            .getCurrent().getBounds().width()-14);
        input.setText("");assertEquals(11,send.getPaddingLeft());
    }
 }
 @Test public void onlineRouting()throws Exception{
    AppStorage store=(AppStorage)field("storage");
    store.saveProviderSecret("tavily_search","mock-search-only");store.saveProviderSecret("nvidia","dummy");
    store.provider("nvidia").put("baseUrl","http://127.0.0.1:1").put("enabled",true);
    store.setSetting("autoWeb",true);
    Field transport=MainActivity.class.getDeclaredField("searchTransport");transport.setAccessible(true);
    java.util.List<String> requests=new java.util.ArrayList<>();
    JSONArray hit=new JSONArray().put(new JSONObject().put("title","臺北天氣").put("host","example.org")
        .put("url","https://example.org/").put("content","臺北天氣有雨"));
    JSONArray miss=new JSONArray().put(new JSONObject().put("title","電影").put("content","旅遊戲劇"));
    transport.set(a,(MainActivity.SearchTransport)(bing,query,keys,news,callback)->{
        assertEquals("臺北天氣",query);assertEquals(bing?"":"mock-search-only",keys);
        requests.add(bing?"Bing":"Tavily");callback.results(bing?miss:hit);return new ApiClient.RequestHandle();
    });
    call("showHome");call("sendChat","請上網查詢臺北天氣");drain();
    assertEquals(java.util.Arrays.asList("Bing","Tavily"),requests);
    JSONArray log=((JSONObject)query("conversation")).getJSONArray("messages");
    assertEquals("Tavily",log.getJSONObject(1).getJSONObject("web").getString("engine"));
    assertFalse(log.toString().contains("mock-search-only"));
    call("stopChat");
    for(int i=0;i<60 && field("activeChat")!=null;i++){Thread.sleep(25);drain();}
    requests.clear();
    transport.set(a,(MainActivity.SearchTransport)(bing,query,keys,news,callback)->{
        requests.add(bing?"Bing":"Tavily");callback.results(hit);return new ApiClient.RequestHandle();
    });
    call("startSearch","臺北天氣","dummy",true,false,true,null,null);drain();
    assertEquals(java.util.Arrays.asList("Bing"),requests);
 }
 @Test public void providersDelete()throws Exception{
    AppStorage store=(AppStorage)field("storage");
    JSONObject nv=store.provider("nvidia");nv.put("enabled",true);
    store.saveProviderSecret("nvidia","first-demo-key\nsecond-demo-key");
    store.saveModelSecret("nvidia","orphan-model","legacy");
    store.saveProviderSecret("gemini","other");
    JSONObject role=new JSONObject().put("id","r").put("preferredProvider","nvidia").put("preferredModel","llama").put("name","保留角色");
    store.getState().getJSONArray("roles").put(role);
    call("showProviders");draw("api");inspect(root,"api");
    lookup(root,"移除 Key").performClick();drain();
    android.app.AlertDialog list=org.robolectric.shadows.ShadowAlertDialog.getLatestAlertDialog();
    list.getListView().performItemClick(null,0,0);drain();
    org.robolectric.shadows.ShadowAlertDialog.getLatestAlertDialog().getButton(-1).performClick();drain();
    assertEquals("second-demo-key",store.providerSecret("nvidia"));
    root.findViewWithTag("delete-nvidia").performClick();drain();
    org.robolectric.shadows.ShadowAlertDialog.getLatestAlertDialog().getButton(-2).performClick();drain();
    assertNotNull(store.provider("nvidia"));
    root.findViewWithTag("delete-nvidia").performClick();drain();
    org.robolectric.shadows.ShadowAlertDialog.getLatestAlertDialog().getButton(-1).performClick();drain();
    AppStorage loaded=new AppStorage(a);
    assertNull(loaded.provider("nvidia"));assertEquals("",loaded.modelSecret("nvidia","orphan-model"));
    assertEquals("other",loaded.providerSecret("gemini"));
    assertEquals("",loaded.settings().optString("defaultProvider"));
    assertFalse(role.has("preferredProvider"));assertEquals("保留角色",role.getString("name"));
    call("addCustomProvider");drain();
    org.robolectric.shadows.ShadowAlertDialog.getLatestAlertDialog().getButton(-2).performClick();drain();
    assertEquals(9,store.getState().getJSONArray("providers").length());
    JSONArray arr=store.getState().getJSONArray("providers");
    while(arr.length()>0)assertTrue(store.deleteProvider(arr.getJSONObject(0).getString("id")));
    assertEquals(0,new AppStorage(a).getState().getJSONArray("providers").length());
    call("showProviders");draw("api-empty");
    lookup(root,"加回內建服務").performClick();drain();
    org.robolectric.shadows.ShadowAlertDialog.getLatestAlertDialog().getListView().performItemClick(null,7,7);drain();
    assertNotNull(new AppStorage(a).provider("nvidia"));
    assertFalse(store.provider("nvidia").getBoolean("enabled"));
 }
 @Test public void adjacentTable()throws Exception{
    String md="以下是一份簡易表格，測試我在不同領域的能力範圍。\n"
        +"| 測試項目 | 可能的輸入 | 期望輸出 | 備註 |\n|----------|-----------|----------|------|\n"
        +"| **一般知識提問** | “2026年台灣的總統是誰？” | 名稱、任期簡述 | 需根據已知資料 |\n"
        +"| **語言翻譯** | “Translate 'Hello World' to Chinese” | “你好，世界” | 支援多語言 |\n"
        +"| **程式碼寫作** | “寫一個 Python 迴圈列印 1~10” | 完整程式碼 | 支援多語言與語法高亮 |\n"
        +"| **程式碼解讀** | 提供程式碼段，問「這段程式碼做什麼？」 | 逐行說明 | 可支援 C/C++/Java/Python 等 |\n"
        +"| **技術說明** | “什麼是 Kubernetes 的 pod？” | 技術概念、工作原理 | 可加入簡易圖表 |\n"
        +"| **簡報/筆記** | “用 Markdown 整理會議紀錄” | 標題、列表、表格 | 支援 Markdown |\n"
        +"| **圖表生成** | “請畫 2023 年台灣人口分佈 pie” | JSON 配置，生成圖表 | 需要 chart 區塊 |\n"
        +"| **SVG 繪圖** | “畫一個簡單的心形” | 靜態 SVG 代碼 | 直接回傳 SVG 代碼區塊 |\n"
        +"| **資料分析** | “將以下數據做平均值” | 計算結果 | 需提供數據集 |\n"
        +"| **創意寫作** | “寫一首關於春天的短詩” | 文字內容 | 可自由風格 |\n測試方法";
    AppStorage st=(AppStorage)field("storage");
    st.settings().put("defaultModel","gpt-oss-20b");
    Field id=MainActivity.class.getDeclaredField("currentConversationId");id.setAccessible(true);id.set(a,"table-test");
    JSONObject reply=new JSONObject().put("role","assistant").put("model","gpt-oss-20b").put("content",md);
    st.getState().getJSONArray("conversations").put(new JSONObject().put("id","table-test").put("messages",new JSONArray().put(reply)));
    for(String skin:new String[]{"pixel","sakura","native"}){
        st.settings().put("appearance",skin).put("fontScale",skin.equals("native")?1.0:1.5);
        w=skin.equals("native")?360:320;h=810;
        call("showChat");draw("table-chat-"+skin);
        ScrollView chat=(ScrollView)field("activeScrollView");chat.scrollTo(0,0);
        draw("table-chat-"+skin);assertNotNull(root.findViewWithTag("markdown-table"));
        if(skin.equals("pixel")){
            assertSame(chat,root.findViewWithTag("pixel-viewport"));
            assertNotNull(chat.getBackground());
            chat.scrollTo(0,185);draw("pixel-frame");
            assertTrue(chat.getScrollY()>0);
            int[] edge=new int[2],dock=new int[2];chat.getLocationOnScreen(edge);
            ((View)((View)field("composer")).getParent()).getLocationOnScreen(dock);
            assertTrue(dock[1]-edge[1]-chat.getHeight()>=8);
            chat.scrollTo(0,0);
        }
        if(!skin.equals("native"))assertNotNull(lookup(root,"返回表格"));
        else lookup(root,"逐列閱讀").performClick();
        draw("table-reading-"+skin);inspect(root,"table-reading-"+skin);
        assertNotNull(lookup(root,"返回表格"));
        lookup(root,"返回表格").performClick();draw("table-back-"+skin);inspect(root,"table-back-"+skin);
        assertEquals(md,reply.getString("content"));
    }
    LinearLayout box=new LinearLayout(a);box.setOrientation(1);box.setPadding(16,16,16,16);
    root=box;box.setBackgroundColor(0xfffaf8f5);w=360;h=1100;
    call("renderMessageBody",box,md);
    HorizontalScrollView sc=box.findViewWithTag("markdown-table");assertNotNull(sc);
    draw("table-fixed");assertTrue(sc.canScrollHorizontally(1));
    TableLayout table=(TableLayout)sc.getChildAt(0);
    assertEquals(11,table.getChildCount());
    for(int i=0;i<11;i++)assertEquals(4,((TableRow)table.getChildAt(i)).getChildCount());
    assertNotNull(lookup(table,"可自由風格"));assertNull(lookup(table,"測試方法"));
    assertNotNull(lookup(box,"測試方法"));assertNotNull(lookup(box,"複製表格"));
    sc.scrollTo(table.getWidth(),0);draw("table-right");assertTrue(sc.getScrollX()>0);
    lookup(box,"逐列閱讀").performClick();draw("table-records");
    assertEquals(View.GONE,sc.getVisibility());assertNotNull(lookup(box,"返回表格"));
    lookup(box,"返回表格").performClick();draw("table-return");assertEquals(View.VISIBLE,sc.getVisibility());
    for(String other:new String[]{"前言\r\n甲 | 乙\r\n:---|---:\r\n1 | 2","~~~md\n"+md+"\n~~~"}){
        box.removeAllViews();call("renderMessageBody",box,other);assertNotNull(box.findViewWithTag("markdown-table"));
    }
    for(String other:new String[]{"~~~python\n"+md+"\n~~~","這是 A | B\n不是表格 | 假資料"}){
        box.removeAllViews();call("renderMessageBody",box,other);assertNull(box.findViewWithTag("markdown-table"));
    }
 }
 @Test public void markdown()throws Exception{
    String md="## 三日行程\n\n- **出發**：臺北車站\n- 第二站：淡水\n\n| 日期 | 地點 | 預算 |\n| :--- | :---: | ---: |\n| 第一天 | 淡水老街 | $350 |\n| 第二天 | 北投溫泉 | $500 |\n| 第三天 | 大稻埕 | $420 |\n\n> 以上為交通與餐飲預算。\n\n[檢視網站](https://example.org)";
    LinearLayout block=new LinearLayout(a);block.setOrientation(1);block.setPadding(16,16,16,16);
    call("renderMessageBody",block,md);
    assertNotNull(lookup(block,"三日行程"));assertNotNull(lookup(block,"複製表格"));
    assertNotNull(lookup(block,"北投溫泉"));assertNull(lookup(block,"---"));
    root=block;block.setBackgroundColor(0xfffaf8f5);draw("markdown");
    assertTrue(lookup(root,"淡水老街").getHeight()>0);
    w=320;((AppStorage)field("storage")).settings().put("fontScale",1.5);
    block.removeAllViews();
    call("renderMessageBody",block,"| 欄位 | 說明 | 狀態 |\n|---|---|---|\n| A\\|B | **中文**<br>English文字與長字串_12345678901234567890 | 已完成 |");
    draw("markdown-auto");if(lookup(root,"返回表格")!=null)lookup(root,"返回表格").performClick();
    draw("markdown-large");assertNotNull(lookup(root,"A|B"));assertNotNull(lookup(root,"中文\nEnglish"));
    HorizontalScrollView sc=root.findViewWithTag("markdown-table");
    assertTrue(sc.canScrollHorizontally(1));
    TextView cell=(TextView)lookup(root,"中文");
    assertTrue(cell.getLayout().getHeight()<=cell.getHeight()-cell.getPaddingTop()-cell.getPaddingBottom()+2);
    assertTrue(query("globalSystemPrompt",new JSONObject()).toString().contains("Markdown"));
 }
 @Test public void colorCode()throws Exception{
     String cpp="#include <iostream>\n#include <vector>\n\n// 計算 n 的階乘\nunsigned long long factorial(int n) {\n    if (n < 0) return 0;\n    int result = 1;\n    for (int i=2; i<=n; ++i)\n        result *= i;\n    return result;\n}\n\nint main() {\n    std::cout << \"https://例子/if\";\n    return 0;\n}";
     String source="~~~cpp\n"+cpp+"\n~~~";
     LinearLayout block=new LinearLayout(a);block.setOrientation(1);root=block;
     call("renderMessageBody",block,source);
     draw("syntax-cpp");
     TextView code=(TextView)lookup(block,"factorial");
     android.text.Spanned text=(android.text.Spanned)code.getText();
     assertEquals(cpp,text.toString().trim());
     java.util.Set<Integer> colors=new java.util.HashSet<>();
     for(String token:new String[]{"#include","<iostream>","unsigned","factorial","// 計算","return","0","std"}){
         int i=cpp.indexOf(token);
         android.text.style.ForegroundColorSpan[] spans=text.getSpans(i,i+1,android.text.style.ForegroundColorSpan.class);
         assertEquals(token,1,spans.length);colors.add(spans[0].getForegroundColor());
     }
     assertEquals(8,colors.size());
     int url=cpp.indexOf("https");
     assertEquals(1,text.getSpans(url,url+13,android.text.style.ForegroundColorSpan.class).length);
     String py="def calc(n):\n\treturn n // 2 # 中文\n";
     assertEquals(py,CodeColor.paint(py,"python",true).toString());
     lookup(block,"複製").performClick();
     android.content.ClipboardManager clip=(android.content.ClipboardManager)a.getSystemService(android.content.Context.CLIPBOARD_SERVICE);
     assertEquals(text.toString(),clip.getPrimaryClip().getItemAt(0).getText().toString());
  }
  @Test public void webLinks()throws Exception{
     LinearLayout block=new LinearLayout(a);
     call("renderMessageBody",block,"[官網](https://example.com/page#intro) 和 https://example.org/a?q=1&b=2。另見 \u0060https://code.example\u0060");
     TextView view=(TextView)lookup(block,"官網");
     android.text.Spanned sp=(android.text.Spanned)view.getText();
     WebLinks.WebSpan[] spans=sp.getSpans(0,sp.length(),WebLinks.WebSpan.class);
     assertEquals(2,spans.length);
     assertEquals("https://example.com/page#intro",spans[0].getURL());
     assertEquals("https://example.org/a?q=1&b=2",spans[1].getURL());
     assertFalse(WebLinks.valid("file:///test"));
     assertFalse(WebLinks.valid("https://user:pass@example.org"));
     ((FrameLayout)field("body")).addView(block,new FrameLayout.LayoutParams(-1,-2));
     draw("web-links");
     int offset=sp.getSpanStart(spans[1])+3;
     float x=view.getLayout().getPrimaryHorizontal(offset)+view.getTotalPaddingLeft();
     float y=view.getLayout().getLineTop(view.getLayout().getLineForOffset(offset))+view.getTotalPaddingTop()+5;
     long now=android.os.SystemClock.uptimeMillis();
     for(int action:new int[]{MotionEvent.ACTION_DOWN,MotionEvent.ACTION_UP}){
         MotionEvent e=MotionEvent.obtain(now,now+action*50,action,x,y,0);
         view.dispatchTouchEvent(e);e.recycle();
     }
     drain();
     android.content.Intent intent=Shadows.shadowOf(a).getNextStartedActivity();
     assertEquals("com.android.chrome",intent.getPackage());
     assertEquals(spans[1].getURL(),intent.getDataString());assertNull(Shadows.shadowOf(a).getNextStartedActivity());
     block.removeAllViews();call("renderMessageBody",block,"| 地點 | 日期 |\n|---|---|\n| [淡水](https://example.net/weather) | 週三 |");
     sp=(android.text.Spanned)((TextView)lookup(block,"淡水")).getText();
     assertEquals(1,sp.getSpans(0,sp.length(),WebLinks.WebSpan.class).length);
  }
  @Test public void replyStats()throws Exception{
     JSONObject m=new JSONObject().put("role","assistant").put("content","測試 hello").put("model","gpt-oss-20b").put("outputTokens",73).put("answerMs",2700).put("answeredAt",1800000000000L);
     LinearLayout block=new LinearLayout(a);block.setOrientation(1);
     call("addMessage",block,m);
     assertNotNull(lookup(block,"73 tokens · 3 字 · 2.7 秒"));
     Field field=MainActivity.class.getDeclaredField("roleMode");field.setAccessible(true);field.setBoolean(a,true);
     block.removeAllViews();call("addMessage",block,m);
     assertNull(block.findViewWithTag("reply-stats"));
     assertNull(lookup(block,"gpt-oss-20b"));
  }
  @Test public void checkModels()throws Exception{
     String seq="BYRG";
     assertTrue(ModelProbe.image(seq).startsWith("data:image/png;base64,iVBOR"));
     JSONObject m=new JSONObject().put("content",seq);
     JSONObject data=new JSONObject().put("choices",new JSONArray().put(new JSONObject().put("message",m)));
     assertTrue(ModelProbe.check(0,data,seq));assertTrue(ModelProbe.check(1,data,seq));
     assertFalse(ModelProbe.check(1,data,"RYBG"));assertFalse(ModelProbe.check(2,data,seq));assertFalse(ModelProbe.check(3,data,seq));
     m.put("tool_calls",new JSONArray("[{\"function\":{\"name\":\"nynex_echo\"}}]")).put("reasoning_content","test");
     for(int i=0;i<4;i++){
         assertTrue(ModelProbe.check(i,data,seq));
         JSONObject body=ModelProbe.payload("https://example.org","sample",i,seq);
         assertEquals(1,body.getJSONArray("messages").length());assertEquals(i==2,body.has("tools"));
         assertEquals(i==3,body.has("reasoning_effort"));assertEquals(i==1,body.toString().contains("image_url"));
     }
     call("probeResults","測試模型",new String[]{"通過","不支援此請求","通過","無法確認"});
     assertNotNull(org.robolectric.shadows.ShadowAlertDialog.getLatestAlertDialog());
  }
  @Test public void management()throws Exception{
     AppStorage st=(AppStorage)field("storage");
     st.settings().put("defaultProvider","nvidia").put("defaultModel","openai/gpt-oss-20b").put("theme","dark").put("reduceMotion",true);
     st.settings().put(Thinking.key("nvidia","openai/gpt-oss-20b"),"none");
     call("showHome");draw("default-effort");
     assertTrue(((TextView)root.findViewWithTag("effort-trigger")).getText().toString().contains("預設"));
     ((EditText)field("composer")).setText("測試");
     call("tokenMeter");draw("usage");assertNotNull(lookup(root,"當前輸入"));call("discardSheet");
     assertEquals(0,query("capability","nvidia","openai/gpt-oss-20b","vision"));
     assertEquals(-1,query("capability","nvidia","sample","vision"));
     call("rememberCapabilities","nvidia",new JSONObject("{\"id\":\"sample\",\"architecture\":{\"input_modalities\":[\"text\",\"image\"]},\"supported_parameters\":[\"tools\",\"reasoning\"]}"));
     assertEquals(1,query("capability","nvidia","sample","vision"));
     assertEquals(1,query("capability","nvidia","sample","tools"));
    assertEquals(1,query("capability","nvidia","sample","think"));
     call("manageCatalog","nvidia");draw("model-admin");assertNotNull(lookup(root,"模型管理"));
     call("discardSheet");call("mcpPanel");
     assertNotNull(org.robolectric.shadows.ShadowAlertDialog.getLatestAlertDialog());
     String packet="{\"id\":1,\"result\":{\"ok\":true}}";
     for(boolean sse:new boolean[]{true,false}){
       String body=sse?"data: "+packet+"\r\n\r\n":packet;
       assertTrue(RemoteTools.read(new ByteArrayInputStream(body.getBytes("UTF-8")),sse,1).getBoolean("ok"));
     }
     try{new RemoteTools("http://example.org","");fail();}catch(IOException expected){}
  }
  @Test public void quickAdd()throws Exception{
    AppStorage st=(AppStorage)field("storage");
    st.settings().put("theme","dark");
    call("showHome");draw("quick-home");
    for(int i:new int[]{1,2}){
        call("showToolActionSheet");
        Shadows.shadowOf(android.os.Looper.getMainLooper()).idleFor(260,java.util.concurrent.TimeUnit.MILLISECONDS);
        draw("quick-dark");
        root.findViewWithTag("add-"+i).performClick();
        android.content.Intent intent=Shadows.shadowOf(a).getNextStartedActivityForResult().intent;
        assertEquals(i==1?"image/*":"*/*",intent.getType());
        assertNull(field("activeBottomSheet"));
    }
 }
 @Test public void effortControl()throws Exception{
    AppStorage st=(AppStorage)field("storage");
    String model="openai/gpt-oss-20b",id="nvidia";
    st.settings().put("defaultModel",model).put("defaultProvider",id).put("theme","dark").put("reduceMotion",true);
    for(String skin:new String[]{"native","pixel","sakura"}){
        st.settings().put("appearance",skin).put("fontScale",skin.equals("native")?1.0:1.5)
            .put("accentColor",skin.equals("pixel")?"#34787B":"#AF485B").put("theme",skin.equals("native")?"dark":"light");
        w=skin.equals("native")?390:320;h=760;
        call("showHome");draw("effort-start-"+skin);
        View button=root.findViewWithTag("effort-trigger");button.performClick();
        draw("effort-open-"+skin);
        SeekBar slider=root.findViewWithTag("thinking-level");
        assertNotNull(slider);assertEquals(5,slider.getMax());
        long now=android.os.SystemClock.uptimeMillis();
        for(int action:new int[]{MotionEvent.ACTION_DOWN,MotionEvent.ACTION_MOVE,MotionEvent.ACTION_UP}){
            MotionEvent ev=MotionEvent.obtain(now,now+50,action,action==MotionEvent.ACTION_DOWN?18:slider.getWidth()-18,24,0);
            slider.dispatchTouchEvent(ev);ev.recycle();
        }
        assertEquals("ultra",st.settings().optString(Thinking.key(id,model)));
        slider.setProgress(1);
        Shadows.shadowOf(android.os.Looper.getMainLooper()).idleFor(350,java.util.concurrent.TimeUnit.MILLISECONDS);
        draw("effort-"+skin);
        assertEquals("medium",st.settings().optString(Thinking.key(id,model)));
        assertEquals(((Integer)query("primary")).intValue(),((TextView)lookup(root.findViewWithTag("effort-sheet"),"中")).getCurrentTextColor());
        inspect((View)field("activeBottomSheet"),"effort-"+skin);
        for(int n=2;n<=5;n++){
            slider.setProgress(n);
            Shadows.shadowOf(android.os.Looper.getMainLooper()).idleFor(350,java.util.concurrent.TimeUnit.MILLISECONDS);
            draw("effort-"+skin+"-"+n);
            assertNotEquals(((Integer)query("primary")).intValue(),((TextView)lookup(root.findViewWithTag("effort-sheet"),Thinking.label(Thinking.levels("https://integrate.api.nvidia.com/v1",model)[n]))).getCurrentTextColor());
        }
        root.findViewWithTag("reset-effort").performClick();
        assertEquals(0,slider.getProgress());assertFalse(st.settings().has(Thinking.key(id,model)));
        slider.setProgress(3);
        root.findViewWithTag("change-effort-model").performClick();
        assertNotNull(lookup(root,"選擇 AI 模型"));
        call("discardSheet");button.performClick();
        assertEquals(3,((SeekBar)root.findViewWithTag("thinking-level")).getProgress());
        call("closeBottomSheet");button.performClick();
        Shadows.shadowOf(android.os.Looper.getMainLooper()).idleFor(400,java.util.concurrent.TimeUnit.MILLISECONDS);
        assertNotNull(root.findViewWithTag("thinking-level"));call("discardSheet");
    }
    st.settings().put("defaultModel","google/gemma-3-12b-it").put("reduceMotion",true);
    call("showHome");root.findViewWithTag("effort-trigger").performClick();
    assertNull(root.findViewWithTag("thinking-level"));call("closeBottomSheet");assertNull(field("activeBottomSheet"));
    call("editRole",(Object)null);draw("new-role");
    lookup(root,"模型").performClick();draw("role-model");
    root.findViewWithTag("role-effort-high").performClick();draw("role-fixed");
    JSONObject draft=(JSONObject)field("editingRole");
    String k=Thinking.key(id,model);
    st.settings().put(k,"medium");
    assertEquals("high",query("effortFor",draft,k));assertEquals("medium",query("effortFor",null,k));
    root.findViewWithTag("role-effort-").performClick();assertEquals("medium",query("effortFor",draft,k));
    JSONObject b=new JSONObject().put("max_tokens",768).put("temperature",1);
    Thinking.apply(b,"https://api.openai.com/v1","gpt-5.2","xhigh");
    assertEquals("xhigh",b.getString("reasoning_effort"));assertEquals(1152,b.getInt("max_completion_tokens"));assertFalse(b.has("temperature"));
    JSONObject ultra=new JSONObject().put("max_tokens",1536);
    Thinking.apply(ultra,"https://integrate.api.nvidia.com/v1",model,"ultra");
    assertEquals(4608,ultra.getInt("max_tokens"));assertEquals("high",ultra.getString("reasoning_effort"));
    JSONObject plain=new JSONObject();
    Thinking.apply(plain,"https://api.groq.com/openai/v1","gemma-3-12b-it","high");assertEquals(0,plain.length());
    Thinking.apply(plain,"https://api.groq.com/openai/v1","qwen/qwen3.8-27b","medium");assertEquals("medium",plain.getString("reasoning_effort"));
    JSONObject disabled=new JSONObject();
    Thinking.apply(disabled,"https://api.deepseek.com","deepseek-v4-flash","none");
    assertEquals("disabled",disabled.getJSONObject("thinking").getString("type"));assertFalse(disabled.has("reasoning_effort"));
 }
 @Test public void overlays()throws Exception{
    AppStorage store=(AppStorage)field("storage");
    for(String skin:new String[]{"native","pixel","sakura"}){
        w=320;h=550;
        store.settings().put("appearance",skin).put("fontScale",1.5);
        call("showHome");draw("before-tools-"+skin);call("showToolActionSheet");
        Shadows.shadowOf(android.os.Looper.getMainLooper()).idleFor(250,java.util.concurrent.TimeUnit.MILLISECONDS);
        draw("tools-"+skin);
        assertNotNull(lookup(root,"相機"));assertNotNull(lookup(root,"相片"));
        inspect((View)field("activeBottomSheet"),"add-"+skin);
        root.findViewWithTag("add-3").performClick();draw("more-tools-"+skin);
        inspect((View)field("activeBottomSheet"),"tools-"+skin);
        call("closeBottomSheet");call("showModelBottomSheet",false,"","");
        FrameLayout sheet=(FrameLayout)field("activeBottomSheet");
        Shadows.shadowOf(android.os.Looper.getMainLooper()).idleFor(300,java.util.concurrent.TimeUnit.MILLISECONDS);
        assertSame(sheet,field("activeBottomSheet"));assertSame(field("body"),sheet.getParent());
        draw("models-"+skin);inspect(sheet,"models-"+skin);
        call("changeModelProviderInPicker",false,"");call("closeBottomSheet");call("showSettings");
        Shadows.shadowOf(android.os.Looper.getMainLooper()).idleFor(400,java.util.concurrent.TimeUnit.MILLISECONDS);
        assertNull(field("activeBottomSheet"));assertNotNull(lookup(root,"設定與偏好"));
        call("memorySettings");a.onBackPressed();assertNotNull(lookup(root,"設定與偏好"));
        call("showHome");call("showDrawer");a.onBackPressed();
        Shadows.shadowOf(android.os.Looper.getMainLooper()).idleFor(400,java.util.concurrent.TimeUnit.MILLISECONDS);
        assertNull(field("activeDrawer"));
    }
 }
 @Test public void matrix()throws Exception{
    AppStorage st=(AppStorage)field("storage");
    java.util.List<String> issues=new java.util.ArrayList<>();
    int count=0;
    for(String theme:new String[]{"native","sakura","pixel"}){
        st.settings().put("appearance",theme);
        for(int width:new int[]{320,390,720}){
            w=width;h=w==720?290:w==320?568:844;
            st.settings().put("theme",w==390?"dark":"light").put("fontScale",w==320?1.5:1);
            for(String page:new String[]{"showHome","showSettings","showAppearanceSettings","memorySettings","showGlobalAiSettings","showDataSettings","showAboutSettings","showProviders","showChatList","showRoles"}){
                String name="audit-"+theme+"-"+width+"-"+page;
                call(page);draw(name);count++;
                try{inspect(root,name);}catch(AssertionError e){issues.add(e.getMessage());}
            }
        }
    }
    try(PrintWriter out=new PrintWriter("audit.txt","UTF-8")){
        out.println(count);for(String msg:issues)out.println(msg);
    }
    assertTrue(issues.toString(),issues.isEmpty());
 }
 @Test public void historySettings()throws Exception{
    call("memorySettings");draw("memory-controls");inspect(root,"memory");
    for(String key:new String[]{"generalHistory","roleHistory","usePinned","useSummary","useExcerpts"}){
        CheckBox item=root.findViewWithTag(key);
        assertTrue(item.isChecked());item.performClick();
        assertFalse(new AppStorage(a).settings().getBoolean(key));
    }
    JSONObject c=new JSONObject().put("id","chat").put("messages",new JSONArray());
    ((AppStorage)field("storage")).getState().getJSONArray("conversations").put(c);
    call("editChatMemory",c);drain();
    android.app.AlertDialog dlg=org.robolectric.shadows.ShadowAlertDialog.getLatestAlertDialog();
    first(dlg.getWindow().getDecorView()).setText("測試固定記憶");
    dlg.getButton(-1).performClick();drain();
    assertEquals("測試固定記憶",c.getString("pinnedMemory"));
 }
 @Test public void privacy()throws Exception{
    call("showHome");draw("private-entry");
    AppStorage store=new AppStorage(a);
    String before=store.getState().toString();
    org.robolectric.android.controller.ActivityController<PrivateActivity> screen=Robolectric.buildActivity(PrivateActivity.class).setup();
    PrivateActivity view=screen.get();
    assertTrue((view.getWindow().getAttributes().flags & WindowManager.LayoutParams.FLAG_SECURE)!=0);
    root=view.findViewById(android.R.id.content);
    draw("private");
    assertNotNull(lookup(root,"暫存對話"));
    EditText field=first(root);assertFalse(field.isSaveEnabled());
    assertTrue((field.getImeOptions() & android.view.inputmethod.EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING)!=0);
    field.setText("測試不留紀錄");
    android.os.Bundle saved=new android.os.Bundle();screen.pause().saveInstanceState(saved).stop();
    assertTrue(view.isFinishing());assertEquals(0,field.length());assertTrue(saved.isEmpty());
    assertEquals(before,new AppStorage(a).getState().toString());
    screen.destroy();
 }
 @Test public void windowBoundary()throws Exception{
     org.json.JSONArray log=new org.json.JSONArray();
     org.json.JSONObject chat=new org.json.JSONObject().put("messages",log),cfg=new org.json.JSONObject();
     for(int i=0;i<4;i++)log.put(new org.json.JSONObject().put("role",i%2==0?"user":"assistant").put("content",new String(new char[2250]).replace((char)0,'文')));
     assertEquals(9000,RoleContext.windowUsage(chat,cfg)[0]);
     assertNotNull(RoleContext.plan(chat,cfg,false));
     assertNull(RoleContext.plan(chat,cfg.put("autoCompress",false),false));
     log.getJSONObject(3).put("content","短");
     assertNull(RoleContext.plan(chat,cfg.put("autoCompress",true),false));
   }
  @Test public void generation()throws Exception{
    call("showGlobalAiSettings");draw("generation");
    SeekBar temp=root.findViewWithTag("temperature100"),top=root.findViewWithTag("topP100"),threshold=root.findViewWithTag("compressionThreshold");
    assertTrue(threshold.isEnabled());((View)root.findViewWithTag("autoCompress")).performClick();
    assertFalse(threshold.isEnabled());((View)root.findViewWithTag("autoCompress")).performClick();
    assertTrue(threshold.isEnabled());
    for(SeekBar bar:new SeekBar[]{temp,top,threshold}){
        long now=android.os.SystemClock.uptimeMillis();
        for(int act:new int[]{0,2,1}){
            MotionEvent event=MotionEvent.obtain(now,now+20,act,bar.getWidth()*(act==0?.2f:.68f),24,0);
            bar.dispatchTouchEvent(event);event.recycle();
        }
        assertEquals(bar.getProgress(),new AppStorage(a).settings().getInt((String)bar.getTag()));
    }
    draw("generation-on");lookup(root,"模型預設").performClick();
    lookup(root,"編輯壓縮提示詞").performClick();drain();
    android.app.AlertDialog prompt=org.robolectric.shadows.ShadowAlertDialog.getLatestAlertDialog();
    first(prompt.getWindow().getDecorView()).setText("保留關鍵約定");
    prompt.getButton(-1).performClick();drain();
    assertEquals("保留關鍵約定",new AppStorage(a).settings().getString("compressionPrompt"));
    assertFalse(new AppStorage(a).settings().has("temperature100"));
    w=320;h=640;
    ((AppStorage)field("storage")).settings().put("fontScale",1.5);
    call("showGlobalAiSettings");draw("generation-small");inspect(root,"generation-small");
 }
 @Test public void search()throws Exception{
    call("showSettings");draw("settings-web");
    ((View)lookup(root,"網路搜尋").getParent().getParent()).performClick();drain();
    android.app.AlertDialog dialog=org.robolectric.shadows.ShadowAlertDialog.getLatestAlertDialog();
    EditText keys=first(dialog.getWindow().getDecorView());assertNotNull(keys);
    keys.setText("mock-key1\nmock-key2\nmock-key1");
    dialog.getButton(-1).performClick();drain();
    AppStorage storage=new AppStorage(a);
    assertEquals("mock-key1\nmock-key2",storage.providerSecret("tavily_search"));
    assertFalse(storage.getState().toString().contains("mock-key"));
    assertEquals("auto",storage.settings().getString("searchRoute"));
    call("showHome");draw("web-start");
    call("searchResults","測試搜尋","Tavily",new JSONArray().put(new JSONObject()
        .put("title","測試來源").put("url","https://example.org/").put("host","example.org").put("content","測試摘要")));
    drain();dialog=org.robolectric.shadows.ShadowAlertDialog.getLatestAlertDialog();
    dialog.getButton(-1).performClick();draw("web-result");
    assertTrue(query("attachmentPrompt").toString().contains("測試摘要"));
    assertEquals("測試搜尋",((EditText)field("composer")).getText().toString());
    assertEquals(1,ApiClient.parseBing("<rss><channel><item><title>測試</title><link>https://example.org/</link></item></channel></rss>").length());
 }
 @Test public void themes()throws Exception{
    for(String[] choice:new String[][]{{"Pixel","pixel"},{"玻璃櫻","sakura"},{"原生外觀","native"}}){
       call("showAppearanceSettings");drain();
       View label=lookup(root,choice[0]);assertNotNull(label);
       ((View)label.getParent().getParent()).performClick();
       draw("settings-"+choice[1]);
       assertEquals(choice[1],new AppStorage(a).settings().getString("appearance"));
       call("showHome");draw("home-"+choice[1]);inspect(root,choice[1]);
    }
    call("showGlobalAiSettings");draw("budget");
    assertNotNull(lookup(root,"用量控制"));
 }
 @Test public void commentedBicycle()throws Exception{
    String svg="<svg width='400' height='400' viewBox='0 0 400 400' xmlns='http://www.w3.org/2000/svg'>\n"
       +"<!-- 背景 -->\n<rect width='400' height='400' fill='#e0f7fa'/>\n\n"
       +"<!-- 地面 -->\n<rect y='320' width='400' height='80' fill='#a5d6a7'/>\n"
       +"<!-- 輪子 -->\n<g fill='#333' stroke='#111' stroke-width='5'><circle cx='120' cy='300' r='40'/><circle cx='280' cy='300' r='40'/></g>\n"
       +"<!-- 車架 -->\n<path d='M120 300 L190 180 L280 300 H120 L155 220 H255 L280 300 M155 220 L140 196 M190 180 L210 160' stroke='#d32f2f' fill='none' stroke-width='7'/>\n"
       +"<!-- 座管 -->\n<path d='M125 196 H155 M205 160 H227' stroke='#333' stroke-width='8'/>\n</svg>";
    InlineGraphic graphic=InlineGraphic.parse("svg",svg);
    assertNotNull("含註解的自行車應顯示預覽",graphic);
    assertEquals(0xffe0f7fa,graphic.image.getPixel(50,50));
    assertEquals(0xffa5d6a7,graphic.image.getPixel(50,850));
    assertEquals(0xff333333,graphic.image.getPixel(270,720));
    assertNotNull(InlineGraphic.parse("svg","<!-- 圖片 -->\n"+svg));
    for(String bad:new String[]{"<!DOCTYPE svg>","<!ENTITY x 'a'>","<!-- broken","<script/>","<image href='file:///x'/>","<g onclick='a'/>","<?unsafe test?>","<!-- abc -- bad -->"})
        assertNull(bad,InlineGraphic.parse("svg",svg.replace("<!-- 地面 -->",bad)));
    LinearLayout box=new LinearLayout(a);box.setOrientation(1);box.setPadding(16,16,16,16);
    root=box;box.setBackgroundColor(0xfffaf8f5);
    String fenced="~~~svg\n"+svg+"\n~~~";
    call("addMessage",box,new JSONObject().put("role","assistant").put("model","qwen3.8-27b").put("content",fenced));
    draw("bicycle");assertNotNull(lookup(box,"SVG 圖片"));assertNull(lookup(box,"<!-- 背景 -->"));
    lookup(box,"查看原始碼").performClick();assertNotNull(lookup(box,"<!-- 背景 -->"));
    lookup(box,"收合原始碼").performClick();assertNotNull(lookup(box,"查看原始碼"));
 }
 @Test public void inline()throws Exception{
    String svg="<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 200 100'><circle cx='100' cy='50' r='40' fill='#da5370'/></svg>";
    assertNull(InlineGraphic.parse("svg","<svg><script/></svg>"));
    assertNull(InlineGraphic.parse("svg","<svg><image href='a'/></svg>"));
    assertNull(InlineGraphic.parse("chart","{}"));
    InlineGraphic graphic=InlineGraphic.parse("svg",svg);
    assertNotNull(graphic);assertNotEquals(Color.WHITE,graphic.image.getPixel(450,225));
    LinearLayout block=new LinearLayout(a);block.setOrientation(1);
    String chart="{\"type\":\"bar\",\"title\":\"每週進度\",\"labels\":[\"甲\",\"乙\",\"丙\"],\"values\":[-1,4,6]}";
    assertNotNull(InlineGraphic.parse("chart",chart.replace("bar","line")));
    assertNotNull(InlineGraphic.parse("chart",chart.replace("bar","pie").replace("-1","1")));
    call("renderMessageBody",block,svg+"\n```chart\n"+chart+"\n```");
    assertNotNull(lookup(block,"每週進度"));assertNotNull(lookup(block,"SVG 圖片"));
    lookup(block,"下載 PNG").performClick();
     assertEquals("image/png",Shadows.shadowOf(a).getNextStartedActivityForResult().intent.getType());
     ByteArrayOutputStream out=new ByteArrayOutputStream();
     InlineGraphic.exportPng(svg,out);
     Bitmap png=BitmapFactory.decodeByteArray(out.toByteArray(),0,out.size());
     assertEquals(2048,png.getWidth());assertEquals(1024,png.getHeight());
     assertEquals(0,Color.alpha(png.getPixel(0,0)));assertEquals(255,Color.alpha(png.getPixel(1024,512)));
     block.setBackgroundColor(Color.WHITE);root=block;draw("graphics");
 }
 @Test public void files()throws Exception{
    ByteArrayOutputStream data=new ByteArrayOutputStream();
    try(java.util.zip.ZipOutputStream zip=new java.util.zip.ZipOutputStream(data)){
       zip.putNextEntry(new java.util.zip.ZipEntry("word/document.xml"));
       zip.write("<w:document xmlns:w='word'><w:p><w:t>文件測試</w:t></w:p></w:document>".getBytes("UTF-8"));
    }
    assertTrue(AttachmentReader.office(data.toByteArray()).contains("文件測試"));
    assertEquals("新文字",AttachmentReader.decode("新文字".getBytes("UTF-8")).trim());
    String id=(String)query("draftId");
    AttachmentReader.Result f=new AttachmentReader.Result("圖片","文字辨識結果");
    f.image="data:image/jpeg;base64,AA";
    java.util.Map map=new java.util.HashMap();map.put(f.name,f);
    ((java.util.Map)field("files")).put(id,map);
    ((java.util.List)field("attachmentNames")).add(f.name);
    String text=(String)query("attachmentPrompt");assertTrue(text.contains("文字辨識結果"));
    JSONArray history=new JSONArray().put(new JSONObject().put("role","user").put("content",text));
    JSONArray req=RoleContext.general(history,"");
    call("attachImages",req,id);
    assertEquals(2,req.getJSONObject(0).getJSONArray("content").length());
    assertFalse(history.toString().contains("base64"));
 }
 @Test public void original()throws Exception{
   draw("home");
   assertNotNull(lookup(root,"想聊些什麼"));
   assertNull(lookup(root,"今天想聊什麼"));
   assertNotNull(lookup(root,"gemma-3-12b-it"));
   assertNull(lookup(root,"最近對話"));
   call("showProviders");draw("providers");
   call("showRoles");draw("roles-empty");
   call("showSettings");draw("settings");
 }
 TextView tab(String title){
   View v=lookup(root,title);assertTrue(v instanceof TextView);
   assertEquals(title,((TextView)v).getText().toString());return (TextView)v;
 }
 @Test public void switchTabs() throws Exception {
   AppStorage st=(AppStorage)field("storage");
   st.getState().getJSONArray("roles").put(new JSONObject().put("id","other").put("name","晴"));
   for(int width:new int[]{320,390,720}){
      w=width;h=w==720?400:800;
      st.settings().put("theme",w==390?"dark":"light").put("fontScale",w==320?1.4:1);
      call("showHome");draw("tabs-"+w);
      TextView left=tab("對話"),right=tab("角色");
      assertTrue(left.isSelected());assertFalse(right.isSelected());
      int[] l=new int[2],rr=new int[2];left.getLocationOnScreen(l);right.getLocationOnScreen(rr);
      assertTrue(Math.abs(l[0]+rr[0]+right.getWidth()-w)<=2);
      assertTrue(left.getHeight()>=48 && right.getWidth()>=48);
   }
   ((EditText)field("composer")).setText("一般草稿");
   ((java.util.ArrayList<String>)field("attachmentNames")).add("一般文件");
   tab("角色").performClick();assertEquals("roles",field("page"));
   call("startNewRoleConversation","other");
   assertEquals("",((EditText)field("composer")).getText().toString());
   assertEquals("",query("joinAttachments"));
   ((EditText)field("composer")).setText("劇情草稿");
   for(int i=0;i<5;i++){
     tab("對話").performClick();
     assertEquals("一般草稿",((EditText)field("composer")).getText().toString());
     assertEquals("一般文件",query("joinAttachments"));
     tab("角色").performClick();
     assertEquals("other",field("currentRoleId"));
     assertEquals("劇情草稿",((EditText)field("composer")).getText().toString());
   }
   tab("角色").performClick();assertEquals("roles",field("page"));
   tab("對話").performClick();assertEquals("一般草稿",((EditText)field("composer")).getText().toString());
 }
 void inspect(View v,String file){
   if(v.getVisibility()!=View.VISIBLE)return;
   if(v instanceof TextView && !(v instanceof EditText)){
     TextView t=(TextView)v;
     if(t.getLayout()!=null){
       assertTrue(file+" 高度不足 "+t.getText(),t.getLayout().getHeight()<=t.getHeight()-t.getPaddingTop()-t.getPaddingBottom()+2);
       if(t instanceof android.widget.Switch && t.length()==0)
           assertTrue(file+" switch hit area",t.getWidth()>=48 && t.getHeight()>=48);
       else assertTrue(file+" 文字空間不足 "+t.getText(),t.getWidth()>t.getCompoundPaddingLeft()+t.getCompoundPaddingRight());
     }
   }
   if(v instanceof ViewGroup){
      ViewGroup group=(ViewGroup)v;
      for(int i=0;i<group.getChildCount();i++){
        View child=group.getChildAt(i);
        if(child.getVisibility()!=View.VISIBLE)continue;
        if(group instanceof LinearLayout && i>0){
            View previous=group.getChildAt(i-1);
            if(previous.getVisibility()==View.VISIBLE){
                int delta=((LinearLayout)group).getOrientation()==LinearLayout.HORIZONTAL?
                    child.getLeft()-previous.getRight():child.getTop()-previous.getBottom();
                assertTrue(file+" overlap "+child.getClass(),delta>=-1);
            }
        }
        if(group instanceof LinearLayout || group instanceof FrameLayout){
          if(!(group instanceof HorizontalScrollView))assertTrue(file+" 水平越界 "+child.getClass(),child.getLeft()>=-1 && child.getRight()<=group.getWidth()+1);
          if(!(group instanceof ScrollView))assertTrue(file+" 垂直越界 "+child.getClass(),child.getBottom()<=group.getHeight()+1);
        }
        inspect(child,file);
      }
   }
 }
 @Test public void drawer()throws Exception{
   AppStorage st=(AppStorage)field("storage");
   String[] titles={"整理期末報告的架構","今晚的晚餐靈感","旅行行程與交通安排","用 C++ 寫猜數字遊戲","練習英文口說","整理讀書筆記","週末去哪裡？","長標題測試🌙角色與一般對話.".repeat(10)};
   String[] samples={"先列出研究目的與方法，再整理結果。","番茄、雞蛋和冷飯可以做什麼？","從臺北車站搭火車到花蓮。","可以從 1 到 100 的範圍開始。","How was your day?","幫我整理成三個重點。","想去人少的海邊散步。","測試🌸".repeat(80)};
   JSONArray chats=st.getState().getJSONArray("conversations");
   for(int i=0;i<titles.length;i++){
     chats.put(new JSONObject().put("id","test"+i).put("title",titles[i]).put("updatedAt",System.currentTimeMillis()-i*86400000L)
          .put("messages",new JSONArray().put(new JSONObject().put("role","assistant").put("content",samples[i]))));
   }
   for(int width:new int[]{390,360,320,720}){
     w=width;h=w==720?270:w==320?568:844;
     st.settings().put("theme",w==390?"dark":"light").put("fontScale",w==320?1.5:1);
     call("showHome");draw("check-"+w);inspect(root,"home"+w);
     call("showDrawer");
     FrameLayout layer=(FrameLayout)field("activeDrawer");
     layer.animate().cancel();layer.setAlpha(1);
     View drawer=layer.getChildAt(0);
     drawer.animate().cancel();drawer.setTranslationX(0);
     draw("drawer-"+w);
     inspect(drawer,"drawer"+w);
     assertNotNull(lookup(drawer,titles[0]));
     assertNotNull(lookup(drawer,"模型與 API"));
     EditText search=first(drawer);search.setText("火車");
     Shadows.shadowOf(android.os.Looper.getMainLooper()).idleFor(200,java.util.concurrent.TimeUnit.MILLISECONDS);
     draw("search-"+w);
     assertNotNull(lookup(drawer,titles[2]));
     assertNull(lookup(drawer,titles[0]));
     inspect(drawer,"search"+w);
     ((ViewGroup)layer.getParent()).removeView(layer);
     Field field=MainActivity.class.getDeclaredField("activeDrawer");field.setAccessible(true);field.set(a,null);
   }
 }
 @Test public void bottomSelector()throws Exception{
   AppStorage storage=(AppStorage)field("storage");
   for(int width:new int[]{320,390,720}){
     w=width;h=width==720?280:760;
     storage.settings().put("fontScale",width==320?1.4:1);
     int prior=0;
     for(String name:new String[]{"AI","gemma-3-12b-it","llama-instruct-very-long-model-name-0123456789-12345678901234567890"}){
       storage.settings().put("defaultModel",name);
       call("showHome");draw("bottom-"+width+"-"+name.length());
       TextView model=(TextView)lookup(root,name);
       assertNotNull(model);
       int[] point=new int[2],input=new int[2],send=new int[2];
       model.getLocationOnScreen(point);
       ((View)field("composer")).getLocationOnScreen(input);
       ((View)field("sendButton")).getLocationOnScreen(send);
       assertTrue(point[1]>input[1] && point[1]+model.getHeight()<=h);
       assertEquals(send[0],point[0]+model.getWidth());
       assertTrue(model.getWidth()>=prior);
       prior=model.getWidth();
       if(name.length()>40)assertTrue(model.getLayout().getEllipsisCount(0)>0);
     }
   }
   ((EditText)field("composer")).setText("第一行\n第二行\n第三行\n第四行\n第五行");
   draw("keyboard");
   assertTrue(((View)field("sendButton")).getContentDescription().toString().startsWith("送出"));
   ((EditText)field("composer")).setText("   ");
   assertEquals("語音輸入",((View)field("sendButton")).getContentDescription());
   assertTrue(((EditText)field("composer")).getMaxLines()<=3);
 }
 @Test public void pool()throws Exception{
   AppStorage storage=(AppStorage)field("storage");
   JSONObject provider=storage.provider("nvidia");
   storage.saveModelSecret("nvidia","legacy","older");
   call("editProvider",provider);
   drain();
   android.app.AlertDialog dlg=org.robolectric.shadows.ShadowAlertDialog.getLatestAlertDialog();
   EditText key=findKey(dlg.getWindow().getDecorView());assertNotNull(key);
   key.setText("mockA\nmockB, mockA");
   dlg.getButton(-1).performClick();drain();
   assertFalse(dlg.isShowing());
   AppStorage loaded=new AppStorage(a);
   assertTrue(loaded.provider("nvidia").getBoolean("enabled"));
   for(String id:new String[]{"legacy","new","google/gemma-3-12b-it","vendor/any-chat"}){
     assertEquals("mockA\nmockB",query("providerKey","nvidia",id));
     assertEquals("mockA\nmockB",loaded.modelSecret("nvidia",id));
   }
   assertEquals("",loaded.providerSecret("other"));
   loaded.saveProviderSecret("nvidia","single");
   assertEquals("single",loaded.modelSecret("nvidia","new"));
   assertEquals("single",loaded.modelSecret("nvidia","legacy"));
   loaded.removeProviderSecret("nvidia");
   assertEquals("older",loaded.modelSecret("nvidia","legacy"));
   assertEquals("",loaded.modelSecret("nvidia","new"));
 }
 EditText findKey(View v){
   if(v instanceof EditText && String.valueOf(((EditText)v).getHint()).contains("共用 Key"))return (EditText)v;
   if(v instanceof ViewGroup)for(int i=0;i<((ViewGroup)v).getChildCount();i++){
     EditText e=findKey(((ViewGroup)v).getChildAt(i));if(e!=null)return e;
   }
   return null;
 }
 @Test public void stories()throws Exception{
   AppStorage storage=(AppStorage)field("storage");
   JSONObject state=storage.getState();
   JSONObject role=new JSONObject().put("id","r").put("name","林雨棠").put("description","住在海邊的書店主人").put("avatar","雨").put("instructions","用第一人稱");
   state.getJSONArray("roles").put(role);
   JSONArray messages=new JSONArray().put(new JSONObject().put("role","user").put("content","今晚一起去看電影吧")).put(new JSONObject().put("role","assistant").put("content","好呀，七點在書店門口見。"));
   JSONObject one=new JSONObject().put("roleId","r").put("id","a").put("title","電影").put("messages",messages);
   JSONObject two=new JSONObject().put("roleId","r").put("id","b").put("title","另一個故事").put("messages",new JSONArray());
   state.getJSONArray("roleConversations").put(one).put(two);
   state.getJSONArray("roleMemories").put(new JSONObject().put("roleId","r").put("content","舊的筆記"));
   storage.save();
   call("showRoles");draw("roles");
   call("startNewRoleConversation","r");
   Field id=MainActivity.class.getDeclaredField("currentConversationId");id.setAccessible(true);id.set(a,"a");
   call("showChat");draw("story");
   assertSame(one,query("roleConversation"));
   View model=lookup(root,"gemma-3-12b-it");assertNotNull(model);
   int[] point=new int[2];model.getLocationOnScreen(point);
   assertTrue(point[1]>h-140);
   call("showChatActions",one);
   android.app.AlertDialog actions=org.robolectric.shadows.ShadowAlertDialog.getLatestAlertDialog();
   assertEquals("這段對話的記憶",actions.getListView().getAdapter().getItem(4));
   actions.dismiss();
   call("editChatMemory",one);
   drain();
   android.app.AlertDialog dlg=org.robolectric.shadows.ShadowAlertDialog.getLatestAlertDialog();
   EditText note=first(dlg.getWindow().getDecorView());assertNotNull(note);
   note.setText("記得電影票");dlg.getButton(-1).performClick();drain();
   JSONObject loaded=new AppStorage(a).getState();
   assertEquals(role.toString(),loaded.getJSONArray("roles").getJSONObject(0).toString());
   String context=RoleContext.build(role,loaded.getJSONArray("roleConversations").getJSONObject(0)).toString();
   assertTrue(context.contains("記得電影票"));assertTrue(context.contains("書店門口"));
   assertFalse(context.contains("舊的筆記"));
   assertFalse(RoleContext.build(role,two).toString().contains("電影"));
   assertEquals(1,((java.util.List<?>)query("legacyNotesFor",one)).size());
   tab("對話").performClick();tab("角色").performClick();
   assertSame(one,query("roleConversation"));
   JSONObject original=messages.getJSONObject(1);
   call("regenerateLastAnswer",original);
   assertSame(original,messages.getJSONObject(1));
   Field redo=MainActivity.class.getDeclaredField("redoing");redo.setAccessible(true);
   redo.set(a,true);
   JSONObject reply=new JSONObject().put("role","assistant").put("content","");
   call("beginTurn",messages,"今晚一起去看電影吧",reply);
   assertSame(reply,messages.getJSONObject(1));
   storage.save();
   assertEquals(original.toString(),new AppStorage(a).getState().getJSONArray("roleConversations").getJSONObject(0).getJSONArray("messages").getJSONObject(1).toString());
   assertTrue(AppStorage.restoreRedo(one));assertSame(original,messages.getJSONObject(1));
   redo.set(a,false);
   id.set(a,"b");assertSame(two,query("roleConversation"));
   StringBuilder buf=(StringBuilder)field("streamBuffer");buf.append("尚未完成");
   Field handle=MainActivity.class.getDeclaredField("activeChat");handle.setAccessible(true);
   handle.set(a,new ApiClient.RequestHandle());
   call("startNewRoleConversation","r");
   assertEquals("尚未完成",buf.toString());
   assertNull(query("roleConversation"));
   handle.set(a,null);
 }
 EditText first(View v){
   if(v instanceof EditText)return (EditText)v;
   if(v instanceof ViewGroup)for(int i=0;i<((ViewGroup)v).getChildCount();i++){
     EditText e=first(((ViewGroup)v).getChildAt(i));if(e!=null)return e;
   }
   return null;
 }
}
