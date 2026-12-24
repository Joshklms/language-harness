package language.harness;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Calendar;
import java.util.Scanner;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Once a day, asks the PC how many flashcards are ready and shows a notification if any are. */
public class ReminderReceiver extends BroadcastReceiver {
	static final String REMIND = "language.harness.REMIND";
	private static final int HOUR = 19;

	/** Also run after a restart or an app update, which clear alarms. */
	static void schedule(Context context) {
		Calendar next = Calendar.getInstance();
		next.set(Calendar.HOUR_OF_DAY, HOUR);
		next.set(Calendar.MINUTE, 0);
		next.set(Calendar.SECOND, 0);
		if (next.getTimeInMillis() <= System.currentTimeMillis()) next.add(Calendar.DAY_OF_YEAR, 1);
		PendingIntent alarm = PendingIntent.getBroadcast(context, 0, new Intent(context, ReminderReceiver.class).setAction(REMIND),
			PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
		context.getSystemService(AlarmManager.class).setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next.getTimeInMillis(), alarm);
	}

	@Override
	public void onReceive(Context context, Intent intent) {
		schedule(context);
		if (!REMIND.equals(intent.getAction())) return;
		PendingResult pending = goAsync();
		new Thread(() -> {
			try {
				int due = due();
				if (due != 0) show(context, due < 0 ? "Time to review" : due == 1 ? "1 flashcard due" : due + " flashcards due");
			} finally {
				pending.finish();
			}
		}).start();
	}

	/** Cards a review would serve now, or -1 when the PC can't be reached. */
	private static int due() {
		HttpURLConnection connection = null;
		try {
			connection = (HttpURLConnection) new URL(MainActivity.HOME + "api/plugins/flashcards/call").openConnection();
			connection.setConnectTimeout(4000);
			connection.setReadTimeout(4000);
			connection.setDoOutput(true);
			connection.setRequestProperty("Content-Type", "application/json");
			connection.getOutputStream().write("{\"operation\":\"next-review\",\"input\":{}}".getBytes("UTF-8"));
			// The count is the reply's last field, after any card text.
			try (Scanner body = new Scanner(connection.getInputStream(), "UTF-8").useDelimiter("\\A")) {
				Matcher count = Pattern.compile("\"remaining\":(\\d+)\\}+\\s*$").matcher(body.hasNext() ? body.next() : "");
				return count.find() ? Integer.parseInt(count.group(1)) : -1;
			}
		} catch (Exception e) {
			return -1;
		} finally {
			if (connection != null) connection.disconnect();
		}
	}

	private static void show(Context context, String title) {
		NotificationManager manager = context.getSystemService(NotificationManager.class);
		manager.createNotificationChannel(new NotificationChannel("review", "Flashcard reminders", NotificationManager.IMPORTANCE_DEFAULT));
		PendingIntent open = PendingIntent.getActivity(context, 0, new Intent(context, MainActivity.class).putExtra(MainActivity.REVIEW, true),
			PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
		manager.notify(1, new Notification.Builder(context, "review").setSmallIcon(R.drawable.reminder)
			.setContentTitle(title).setContentText("Tap to open your flashcards").setContentIntent(open).setAutoCancel(true).build());
	}
}
