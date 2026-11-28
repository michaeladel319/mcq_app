package com.mcqscanner.app

import android.content.Context
import com.googlecode.tesseract.android.TessBaseAPI
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream

class TesseractOcrHelper(private val context: Context) {
    private val tessRootDir: File = File(context.filesDir, "tesseract")

    @Synchronized
    private fun ensureTrainedData(): String {
        val tessDataDir = File(tessRootDir, "tessdata")
        if (!tessDataDir.exists()) {
            tessDataDir.mkdirs()
        }
        val target = File(tessDataDir, "eng.traineddata")
        if (!target.exists() || target.length() == 0L) {
            context.assets.open("tessdata/eng.traineddata").use { input ->
                FileOutputStream(target).use { output ->
                    input.copyTo(output)
                }
            }
        }
        return tessRootDir.absolutePath
    }

    private fun runSinglePass(tess: TessBaseAPI, imgFile: File, psm: Int): Pair<String, Int> {
        tess.setPageSegMode(psm)
        tess.setImage(imgFile)
        val text = (tess.utF8Text ?: "").trim()
        val conf = if (text.isNotEmpty()) tess.meanConfidence() else 0
        return Pair(text, conf)
    }

    /**
     * Called from Chaquopy Python (ondevice_engine.py) with preprocessed PNG ROI paths.
     */
    fun recognizeName(thickPath: String, rawPath: String): String {
        val dataPath = ensureTrainedData()
        val tess = TessBaseAPI()
        return try {
            if (!tess.init(dataPath, "eng")) {
                return JSONObject().apply {
                    put("text", "")
                    put("confidence", 0.0)
                }.toString()
            }

            var bestText = ""
            var bestConf = -1
            val candidates = listOf(File(thickPath), File(rawPath))
            val psms = listOf(TessBaseAPI.PageSegMode.PSM_SINGLE_LINE, TessBaseAPI.PageSegMode.PSM_SINGLE_BLOCK)

            outer@ for (file in candidates) {
                if (!file.exists()) continue
                for (psm in psms) {
                    val (t, c) = runSinglePass(tess, file, psm)
                    if (t.isNotEmpty() && c > bestConf) {
                        bestText = t
                        bestConf = c
                    }
                    if (bestText.isNotEmpty() && bestConf >= 90) {
                        break@outer
                    }
                }
            }

            JSONObject().apply {
                put("text", bestText)
                put("confidence", if (bestConf < 0) 0.0 else bestConf.toDouble())
            }.toString()
        } finally {
            tess.recycle()
        }
    }
}
