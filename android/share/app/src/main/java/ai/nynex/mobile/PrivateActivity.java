package ai.nynex.mobile;

import android.app.Activity;
import android.graphics.*;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.text.InputFilter;
import android.text.InputType;
import android.view.*;
import android.view.inputmethod.EditorInfo;
import android.widget.*;
import org.json.*;

// 與一般對話隔離。只在記憶體中保留本次視窗的前文。
public final class PrivateActivity extends Activity {
    private JSONArray recent=new JSONArray();
    private ApiClient.RequestHandle pending;
    private String model,provider,endpoint,mode;
    private LinearLayout chat,intro;
    private ScrollView scroll;
    private TextView status,send;
    private EditText editor;
    private boolean closed;
    private int revision;

    private int dp(int n){return Math.round(n*getResources().getDisplayMetrics().density);}
    private GradientDrawable pill(int color){
        GradientDrawable shape=new GradientDrawable();
        shape.setCornerRadius(dp(26));shape.setColor(color);
        shape.setStroke(dp(1),0xff393939);
        return shape;
    }
    private TextView label(String text,int size,int color){
        TextView view=new TextView(this);
        view.setTextColor(color);view.setTextSize(size);view.setText(text);
        view.setLineSpacing(dp(2),1.05f);view.setGravity(Gravity.CENTER);
        view.setSaveEnabled(false);
        return view;
    }
    private TextView action(String title,View.OnClickListener listener){
        TextView button=label(title,15,Color.WHITE);
        button.setMinHeight(dp(48));button.setMinWidth(dp(48));
        button.setPadding(dp(14),dp(6),dp(14),dp(6));
        button.setBackground(pill(0xff242424));
        button.setOnClickListener(listener);button.setFocusable(true);
        return button;
    }

    @Override protected void onCreate(Bundle state){
        super.onCreate(null);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        getWindow().setStatusBarColor(Color.BLACK);
        getWindow().setNavigationBarColor(Color.BLACK);
        getWindow().getDecorView().setSystemUiVisibility(0);
        LinearLayout root=new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);root.setBackgroundColor(Color.BLACK);
        root.setFitsSystemWindows(true);root.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        if(android.os.Build.VERSION.SDK_INT>=30)root.setImportantForContentCapture(View.IMPORTANT_FOR_CONTENT_CAPTURE_NO_EXCLUDE_DESCENDANTS);
        root.setSaveFromParentEnabled(false);
        LinearLayout layout=new LinearLayout(this);layout.setOrientation(LinearLayout.VERTICAL);
        layout.setPadding(dp(16),dp(8),dp(16),dp(12));
        root.addView(layout,new LinearLayout.LayoutParams(-1,-1));
        LinearLayout bar=new LinearLayout(this);bar.setGravity(Gravity.CENTER_VERTICAL);
        TextView exit=action("×",v->leave());exit.setTextSize(24);exit.setContentDescription("結束並清除暫存對話");
        bar.addView(exit);
        bar.addView(label("暫存模式",14,0xffb9b9b9),new LinearLayout.LayoutParams(0,-2,1));
        ImageView icon=new ImageView(this);icon.setImageResource(R.drawable.ic_private);
        icon.setColorFilter(Color.WHITE);icon.setBackground(pill(0xff242424));icon.setPadding(dp(11),dp(11),dp(11),dp(11));
        icon.setContentDescription("無痕模式");
        bar.addView(icon,new LinearLayout.LayoutParams(dp(48),dp(48)));
        layout.addView(bar);

        scroll=new ScrollView(this);
        scroll.setFillViewport(true);
        chat=new LinearLayout(this);chat.setOrientation(LinearLayout.VERTICAL);
        intro=new LinearLayout(this);intro.setOrientation(LinearLayout.VERTICAL);intro.setGravity(Gravity.CENTER);
        intro.setPadding(dp(10),dp(18),dp(10),dp(18));
        TextView title=label("暫存對話",21,Color.WHITE);title.setTypeface(Typeface.DEFAULT_BOLD);
        intro.addView(title);
        TextView note=label("這段對話不會寫入歷史對話和記憶。\n離開或切到背景就會清除。",15,0xffbdbdbd);
        note.setPadding(0,dp(12),0,dp(18));intro.addView(note);
        intro.addView(label("雲端 API 仍可讀取訊息，並可能依其政策保留。",13,0xffababab));
        chat.addView(intro,new LinearLayout.LayoutParams(-1,-2,1));
        scroll.addView(chat);layout.addView(scroll,new LinearLayout.LayoutParams(-1,0,1));
        status=label("暫存對話",13,0xffc4c4c4);
        status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        status.setPadding(dp(6),dp(8),dp(6),dp(10));layout.addView(status);
        LinearLayout composer=new LinearLayout(this);composer.setGravity(Gravity.CENTER_VERTICAL);
        composer.setPadding(dp(6),dp(4),dp(4),dp(4));composer.setBackground(pill(0xff242424));
        editor=new EditText(this);
        editor.setHint(R.string.private_hint);
        editor.setTextColor(Color.WHITE);editor.setHintTextColor(0xffbbbbbb);
        editor.setBackground(null);editor.setPadding(dp(12),dp(8),dp(8),dp(8));editor.setTextSize(17);
        editor.setSaveEnabled(false);editor.setMaxLines(4);
        editor.setFilters(new InputFilter[]{new InputFilter.LengthFilter(16000)});
        editor.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_FLAG_MULTI_LINE|InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        editor.setImeOptions(EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING|EditorInfo.IME_FLAG_NO_EXTRACT_UI);
        composer.addView(editor,new LinearLayout.LayoutParams(0,-2,1));
        send=action("↑",v->{if(pending==null)submit();else stopGeneration();});
        send.setBackground(new android.graphics.drawable.InsetDrawable(pill(0xff393939),dp(7)));
        send.setPadding(0,0,0,0);send.setTextSize(17);send.setContentDescription("送出至雲端模型");
        composer.addView(send,new LinearLayout.LayoutParams(dp(48),dp(48)));layout.addView(composer);
        setContentView(root);
        provider=getIntent().getStringExtra("provider");
        model=getIntent().getStringExtra("model");
        mode=getIntent().getStringExtra("mode");
        endpoint=getIntent().getStringExtra("endpoint");
        boolean ready=provider!=null && !provider.isEmpty() && model!=null && !model.isEmpty()
            && endpoint!=null && endpoint.startsWith("https://") && !AppStorage.temporaryKey(this,provider,model).isEmpty();
        editor.setEnabled(ready);send.setEnabled(ready);
        if(!ready)send.setAlpha(.4f);
        status.setText(ready?destination():"請返回選擇 HTTPS 雲端模型並設定 Key");
    }

    private String destination(){return android.net.Uri.parse(endpoint).getHost()+" · "+model;}

    private void append(String value,boolean user){
        TextView text=label(value,16,Color.WHITE);
        text.setGravity(Gravity.START);text.setPadding(dp(14),dp(12),dp(14),dp(12));
        if(user)text.setBackground(pill(0xff252525));
        else{WebLinks.bind(text,value);text.setLinkTextColor(0xff9ecbff);}
        LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(-2,-2);
        lp.gravity=user?Gravity.END:Gravity.START;lp.topMargin=dp(10);
        chat.addView(text,lp);
        scroll.post(()->scroll.fullScroll(View.FOCUS_DOWN));
    }

    private void submit(){
        String value=editor.getText().toString().trim();
        if(!editor.isEnabled() || closed || value.isEmpty() || pending!=null)return;
        String keys=AppStorage.temporaryKey(this,provider,model);
        if(keys.isEmpty()){reset("請先設定 API Key");return;}
        try{
            JSONObject user=new JSONObject().put("role","user").put("content",value);
            JSONArray history=new JSONArray();
            for(int i=0;i<recent.length();i++)history.put(recent.get(i));
            history.put(user);
            JSONArray request=RoleContext.general(history,"",mode);
            int task=++revision;
            editor.setEnabled(false);send.setText(R.string.private_stop);send.setContentDescription("停止生成");
            status.setText(R.string.private_working);
            StringBuilder buffer=new StringBuilder();
            pending=ApiClient.streamChat(endpoint,keys,model,request,RoleContext.output(mode),
                getIntent().getIntExtra("temperature",-1),getIntent().getIntExtra("topP",-1),getIntent().getStringExtra("effort"),new ApiClient.ChatListener(){
                public void onThinking(String text){}
                public void onText(String text){buffer.append(text);}
                public void onDone(){runOnUiThread(()->{
                    if(closed || task!=revision)return;
                    String reply=buffer.toString();
                    try{
                        recent.put(user).put(new JSONObject().put("role","assistant").put("content",reply));
                        while(recent.length()>20)recent.remove(0);
                    }catch(JSONException ignored){}
                    editor.setText(null);intro.setVisibility(View.GONE);
                    append(value,true);append(reply,false);reset(destination());
                });}
                public void onError(String error){runOnUiThread(()->{
                    if(!closed && task==revision)reset(error);
                });}
            });
        }catch(JSONException invalid){reset("無法送出訊息");}
    }
    private void reset(String hint){
        pending=null;editor.setEnabled(true);send.setText(R.string.private_send);
        send.setContentDescription("送出至雲端模型");status.setText(hint);
    }
    private void stopGeneration(){
        revision++;if(pending!=null)pending.cancel();reset("已停止生成");
    }
    private void leave(){
        if(closed)return;
        closed=true;revision++;
        if(pending!=null)pending.cancel();
        pending=null;recent=new JSONArray();editor.setText(null);chat.removeAllViews();
        finish();
    }
    @Override protected void onSaveInstanceState(Bundle out){super.onSaveInstanceState(out);out.clear();}
    @Override protected void onStop(){leave();super.onStop();}
    @Override protected void onDestroy(){leave();super.onDestroy();}
}
