package com.mcqscanner.app

import android.net.Uri
import com.chaquo.python.Python
import com.chaquo.python.android.AndroidPlatform
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream

class PythonOmrModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val ocrHelper = TesseractOcrHelper(reactContext.applicationContext)

    override fun getName(): String = "PythonOmrModule"

    private fun ensurePythonStarted() {
        if (!Python.isStarted()) {
            Python.start(AndroidPlatform(reactApplicationContext))
        }
    }

    private fun resolveUriToTempFile(uriString: String): String {
        val ctx = reactApplicationContext
        val uri = Uri.parse(uriString)
        if (uri.scheme == null || uri.scheme == "file") {
            val path = uri.path ?: uriString
            if (File(path).exists()) {
                return path
            }
        }
        val dest = File(ctx.cacheDir, "scan_input_${System.currentTimeMillis()}.jpg")
        ctx.contentResolver.openInputStream(uri)?.use { input ->
            FileOutputStream(dest).use { output ->
                input.copyTo(output)
            }
        } ?: throw IllegalArgumentException("Cannot open image URI: $uriString")
        return dest.absolutePath
    }

    @ReactMethod
    fun dispatch(action: String, payloadJson: String, promise: Promise) {
        scope.launch {
            var tempScanFile: File? = null
            try {
                ensurePythonStarted()
                var finalPayload = payloadJson
                if (action == "scan") {
                    val obj = JSONObject(payloadJson)
                    val rawUri = obj.optString("image_uri", "")
                    if (rawUri.isNotEmpty()) {
                        val resolvedPath = resolveUriToTempFile(rawUri)
                        if (resolvedPath.contains("scan_input_")) {
                            tempScanFile = File(resolvedPath)
                        }
                        obj.put("image_path", resolvedPath)
                        finalPayload = obj.toString()
                    }
                }

                val ctx = reactApplicationContext
                val dbPath = File(ctx.filesDir, "exam_sessions.db").absolutePath
                val cacheDir = ctx.cacheDir.absolutePath

                val py = Python.getInstance()
                val mod = py.getModule("ondevice_engine")
                val resultJson = mod.callAttr(
                    "dispatch",
                    action,
                    finalPayload,
                    dbPath,
                    cacheDir,
                    ocrHelper
                ).toString()

                promise.resolve(resultJson)
            } catch (e: Exception) {
                promise.reject("PYTHON_ENGINE_ERROR", e.message ?: "Embedded Python failed", e)
            } finally {
                tempScanFile?.delete()
            }
        }
    }
}
