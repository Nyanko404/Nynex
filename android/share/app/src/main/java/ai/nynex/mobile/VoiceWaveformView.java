package ai.nynex.mobile;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Color;
import android.view.View;

/** Lightweight animated waveform for the native speech-recognition sheet. */
public final class VoiceWaveformView extends View {
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final float density;
    private float amplitude = 0.34f;
    private float phase;
    private boolean listening = true;

    public VoiceWaveformView(Context context) { this(context, Color.GRAY); }

    public VoiceWaveformView(Context context, int color) {
        super(context);
        density = getResources().getDisplayMetrics().density;
        paint.setColor(color);
        paint.setStyle(Paint.Style.FILL);
        setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
    }

    public void setAmplitude(float value) {
        amplitude = Math.max(0.12f, Math.min(1f, value));
        invalidate();
    }

    public void setPhase(float value) {
        phase = value;
        invalidate();
    }

    public void setListening(boolean value) {
        listening = value;
        invalidate();
    }

    @Override protected void onDraw(Canvas canvas) {
        super.onDraw(canvas);
        final int count = 31;
        final float barWidth = Math.max(2f, density * 2.6f);
        final float spacing = (getWidth() - barWidth) / (count - 1f);
        final float centerY = getHeight() / 2f;
        final float maxHeight = Math.min(density * 24f, getHeight() * 0.42f);
        for (int i = 0; i < count; i++) {
            float position = i / (count - 1f);
            float envelope = 0.18f + 0.82f * (float) Math.pow(Math.sin(Math.PI * position), 0.55);
            float motion = 0.30f + 0.70f * (0.5f + 0.5f * (float) Math.sin(phase + i * 0.73f));
            float level = listening ? amplitude * motion : 0.10f;
            float height = Math.max(density * 3f, density * 3f + maxHeight * envelope * level);
            float x = i * spacing;
            canvas.drawRoundRect(x, centerY - height / 2f, x + barWidth, centerY + height / 2f,
                    barWidth / 2f, barWidth / 2f, paint);
        }
    }
}
