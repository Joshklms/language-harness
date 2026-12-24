package language.harness;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/** Full-screen window onto the harness running on the PC, over Tailscale. */
public class MainActivity extends Activity {
	// shortcut: fixed address, also listed in res/xml/network.xml; add a setting if the PC's Tailscale IP ever changes
	static final String REVIEW = "review";
	static final String HOME = "http://100.96.56.111:3000/";
	private static final int DARK = Color.rgb(0x14, 0x14, 0x14);
	private static final String OFFLINE = "<meta name=viewport content='width=device-width'><body style='background:#141414;color:#ddd;font:17px sans-serif;"
		+ "display:flex;flex-direction:column;justify-content:center;align-items:center;height:90vh;text-align:center;padding:24px'>"
		+ "<h2>Can't reach your PC</h2><p>Check that Tailscale is connected on this device, and that the PC is awake with the harness running.</p>"
		+ "<a href='" + HOME + "' style='margin-top:16px;padding:14px 28px;border-radius:12px;background:#ddd;color:#141414;text-decoration:none'>Try again</a>";

	private WebView web;
	private ValueCallback<Uri[]> picking;

	@Override
	protected void onCreate(Bundle state) {
		super.onCreate(state);
		getWindow().setStatusBarColor(DARK);
		getWindow().setNavigationBarColor(DARK);
		web = new WebView(this);
		web.setBackgroundColor(DARK);
		WebSettings settings = web.getSettings();
		settings.setJavaScriptEnabled(true);
		settings.setDomStorageEnabled(true);
		settings.setAllowFileAccess(false);
		web.setWebViewClient(new WebViewClient() {
			@Override
			public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
				if (request.getUrl().toString().startsWith(HOME)) return false;
				open(new Intent(Intent.ACTION_VIEW, request.getUrl()));
				return true;
			}

			@Override
			public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
				if (request.isForMainFrame()) view.loadDataWithBaseURL(null, OFFLINE, "text/html", "utf-8", null);
			}
		});
		web.setWebChromeClient(new WebChromeClient() {
			@Override
			public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
				if (picking != null) picking.onReceiveValue(null);
				picking = callback;
				Intent pick = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
					.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
				try {
					startActivityForResult(pick, 1);
				} catch (ActivityNotFoundException e) {
					picking = null;
					return false;
				}
				return true;
			}
		});
		setContentView(web);
		if (state == null || web.restoreState(state) == null) web.loadUrl(start(getIntent()));
		ReminderReceiver.schedule(this);
		if (state == null && Build.VERSION.SDK_INT >= 33) requestPermissions(new String[] { Manifest.permission.POST_NOTIFICATIONS }, 2);
	}

	/** The reminder opens the flashcards; the app icon opens home. */
	private static String start(Intent intent) {
		return intent.getBooleanExtra(REVIEW, false) ? HOME + "plugins/flashcards/library" : HOME;
	}

	@Override
	protected void onNewIntent(Intent intent) {
		super.onNewIntent(intent);
		if (intent.getBooleanExtra(REVIEW, false)) web.loadUrl(start(intent));
	}

	private void open(Intent intent) {
		try {
			startActivity(intent);
		} catch (ActivityNotFoundException e) {
			// No app handles this link; stay where we are.
		}
	}

	@Override
	protected void onActivityResult(int code, int result, Intent data) {
		if (picking == null) return;
		Uri[] files = null;
		if (result == RESULT_OK && data != null) {
			if (data.getClipData() != null) {
				files = new Uri[data.getClipData().getItemCount()];
				for (int i = 0; i < files.length; i++) files[i] = data.getClipData().getItemAt(i).getUri();
			} else if (data.getData() != null) {
				files = new Uri[] { data.getData() };
			}
		}
		picking.onReceiveValue(files);
		picking = null;
	}

	@Override
	protected void onSaveInstanceState(Bundle state) {
		super.onSaveInstanceState(state);
		web.saveState(state);
	}

	@Override
	public void onBackPressed() {
		if (web.canGoBack()) web.goBack();
		else super.onBackPressed();
	}
}
