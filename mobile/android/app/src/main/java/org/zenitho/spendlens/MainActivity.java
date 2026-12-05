package org.zenitho.spendlens;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.Gravity;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

public class MainActivity extends Activity {
    private static final Uri WORKSPACE = Uri.parse("https://zenitho.org/mobile");

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setGravity(Gravity.CENTER);
        int padding = Math.round(24 * getResources().getDisplayMetrics().density);
        layout.setPadding(padding, padding, padding, padding);
        TextView title = new TextView(this);
        title.setText("SpendLens");
        title.setTextSize(30);
        TextView message = new TextView(this);
        message.setText("Open your workspace in your browser and sign in to analyze spend and carbon.");
        Button open = new Button(this);
        open.setText("Open SpendLens");
        open.setOnClickListener(view -> {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, WORKSPACE).addCategory(Intent.CATEGORY_BROWSABLE));
            } catch (ActivityNotFoundException e) {
                message.setText("Install an HTTPS browser and open https://zenitho.org/mobile.");
            }
        });
        layout.addView(title);
        layout.addView(message);
        layout.addView(open);
        setContentView(layout);
    }
}
