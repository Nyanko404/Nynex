package ai.nynex.mobile;

import android.graphics.*;
import android.graphics.drawable.*;
import android.view.View;
import android.widget.ImageView;

/** 將兩份主題中的形狀與圖層轉為原生 Drawable，避免載入網頁或外部腳本。 */
final class Skins {
    static final class Pixel extends GradientDrawable {
        final Paint pen=new Paint();
        final int line,step,fill;
        Pixel(int fill,int line,int step){
            this.fill=fill;this.line=line;this.step=step;
            setColor(fill);
        }
        @Override public void draw(Canvas c){
            Rect b=getBounds();
            int d=step;
            if(b.width()<6*d || b.height()<6*d){super.draw(c);return;}
            pen.setColor(line);
            // 四角各留一格，右下多一格硬陰影。
            c.drawRect(b.left+d,b.top,b.right-2*d,b.bottom-d,pen);
            c.drawRect(b.left,b.top+d,b.right-d,b.bottom-2*d,pen);
            c.drawRect(b.left+2*d,b.top+2*d,b.right,b.bottom-d,pen);
            c.drawRect(b.left+2*d,b.bottom-d,b.right-d,b.bottom,pen);
            pen.setColor(fill);
            c.drawRect(b.left+d,b.top+d,b.right-2*d,b.bottom-2*d,pen);
        }
    }

    static GradientDrawable glass(int fill,int radius,boolean dark){
        GradientDrawable g=new GradientDrawable(GradientDrawable.Orientation.TL_BR,
            new int[]{dark?0xf7473d40:0xfaffffff,fill&0xffffff|0xcb000000,dark?0xe2332c2b:0xeef8e7e6});
        g.setStroke(Math.max(1,radius/26),dark?0x63ffffff:0xfbffffff);
        g.setCornerRadius(radius);
        return g;
    }

    static void cat(ImageView mark,boolean animate){
        if(!animate){mark.setImageResource(R.drawable.cat_0);return;}
        AnimationDrawable a=new AnimationDrawable();
        int[] frames={R.drawable.cat_0,R.drawable.cat_1,R.drawable.cat_2,R.drawable.cat_3,R.drawable.cat_4,R.drawable.cat_5};
        int[] times={1400,240,240,140,850,750};
        for(int i=0;i<frames.length;i++)a.addFrame(androidx.core.content.ContextCompat.getDrawable(mark.getContext(),frames[i]),times[i]);
        mark.setImageDrawable(a);
        mark.addOnAttachStateChangeListener(new View.OnAttachStateChangeListener(){
            public void onViewAttachedToWindow(View v){a.start();}
            public void onViewDetachedFromWindow(View v){a.stop();}
        });
    }

    static final class Paper extends Drawable {
        final boolean night,animate;
        final Paint pen=new Paint(Paint.ANTI_ALIAS_FLAG);
        final float density;
        final int[] petals={60,70,25,310,150,140,170,320,250,410,410,80,240,30,200,30,250,310};
        Shader glow;
        final Runnable redraw=this::invalidateSelf;
        Paper(boolean night,float density,boolean animate){
            this.night=night;this.density=density;this.animate=animate;
        }
        @Override protected void onBoundsChange(Rect r){
            glow=new RadialGradient(r.width()*.83f,r.height()*.32f,Math.max(1,r.height()*.67f),
                night?0xff492e39:0xfff2d5dc,night?0xff1f1e1d:0xfff5f1ec,Shader.TileMode.CLAMP);
        }
        @Override public void draw(Canvas c){
            int w=getBounds().width(),h=getBounds().height();
            if(w<1 || h<1)return;
            pen.setShader(glow); c.drawRect(0,0,w,h,pen);pen.setShader(null);
            c.save();c.rotate(-12,w*.74f,h*.71f);
            pen.setColor(night?0x10ffffff:0x0c262524);
            pen.setTextSize(Math.min(w*.6f,240*density));
            pen.setTypeface(Typeface.SERIF);
            c.drawText("猫",w*.46f,h*.79f,pen);c.restore();
            pen.setColor(night?0x4fe1a8b4:0x66cf879b);
            float phase=animate?(android.os.SystemClock.uptimeMillis()%30000)/30000f:0;
            for(int i=0;i<petals.length;i+=3){
                c.save();
                c.translate(w*petals[i]/480f,(h+36*density)*((petals[i+1]/480f+phase)%1)-18*density);
                c.rotate(petals[i+2]+phase*360);
                c.scale(density,density);
                c.drawOval(-4,-9,4,9,pen);
                c.restore();
            }
            if(animate && isVisible() && getCallback()!=null){
                unscheduleSelf(redraw);
                scheduleSelf(redraw,android.os.SystemClock.uptimeMillis()+65);
            }
        }
        @Override public int getOpacity(){return PixelFormat.OPAQUE;}
        @Override public void setAlpha(int a){}
        @Override public void setColorFilter(ColorFilter f){}
    }
}
