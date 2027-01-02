package io.openwaters.signalk;

import android.app.assist.AssistStructure;
import android.os.CancellationSignal;
import android.service.autofill.AutofillService;
import android.service.autofill.FillCallback;
import android.service.autofill.FillContext;
import android.service.autofill.FillRequest;
import android.service.autofill.FillResponse;
import android.service.autofill.SaveCallback;
import android.service.autofill.SaveInfo;
import android.service.autofill.SaveRequest;
import android.util.Log;
import android.view.autofill.AutofillId;
import android.view.autofill.AutofillValue;

import java.util.ArrayList;
import java.util.List;

/**
 * Stands in for a password manager. It asks Android to offer to save the password, and writes what Android hands it to
 * the log, where the test reads it.
 *
 * Android runs it in a process of the test's own package, which has no Kotlin in it. So it is Java.
 */
public class RecordingAutofillService extends AutofillService {
    public static final String TAG = "SignalKAutofill";

    private static final class Field {
        final AutofillId id;
        final String hint;
        final String value;
        final String text;

        Field(AutofillId id, String hint, String value, String text) {
            this.id = id;
            this.hint = hint;
            this.value = value;
            this.text = text;
        }
    }

    private static void look(AssistStructure.ViewNode node, List<Field> found) {
        String[] hints = node.getAutofillHints();
        AutofillId id = node.getAutofillId();
        if (hints != null && hints.length > 0 && id != null) {
            AutofillValue value = node.getAutofillValue();
            CharSequence text = node.getText();
            found.add(new Field(id, hints[0], value != null && value.isText() ? value.getTextValue().toString() : null, text == null ? null : text.toString()));
        }
        for (int index = 0; index < node.getChildCount(); index++) look(node.getChildAt(index), found);
    }

    /**
     * The fields of the newest picture of the screen, which is the one a password manager reads. Another app's are none
     * of its business: nothing of theirs is written down, and nothing is offered to be saved.
     */
    private static List<Field> fieldsOf(List<FillContext> contexts) {
        AssistStructure structure = contexts.get(contexts.size() - 1).getStructure();
        List<Field> found = new ArrayList<>();
        if (!"io.openwaters.signalk".equals(structure.getActivityComponent().getPackageName())) return found;
        for (int index = 0; index < structure.getWindowNodeCount(); index++) look(structure.getWindowNodeAt(index).getRootViewNode(), found);
        return found;
    }

    private static Field find(List<Field> fields, String hint) {
        for (Field field : fields) if (field.hint.equals(hint)) return field;
        return null;
    }

    private static void write(String what, List<Field> fields) {
        for (Field field : fields) Log.i(TAG, what + " " + field.hint + " value=" + field.value + " text=" + field.text);
        Log.i(TAG, what + " done");
    }

    @Override
    public void onFillRequest(FillRequest request, CancellationSignal cancellationSignal, FillCallback callback) {
        List<Field> fields = fieldsOf(request.getFillContexts());
        write("FILL", fields);
        Field password = find(fields, "password");
        if (password == null) {
            callback.onSuccess(null);
            return;
        }
        SaveInfo.Builder save = new SaveInfo.Builder(SaveInfo.SAVE_DATA_TYPE_PASSWORD, new AutofillId[] {password.id});
        Field name = find(fields, "username");
        if (name != null) save.setOptionalIds(new AutofillId[] {name.id});
        callback.onSuccess(new FillResponse.Builder().setSaveInfo(save.build()).build());
    }

    @Override
    public void onSaveRequest(SaveRequest request, SaveCallback callback) {
        write("SAVE", fieldsOf(request.getFillContexts()));
        callback.onSuccess();
    }
}
