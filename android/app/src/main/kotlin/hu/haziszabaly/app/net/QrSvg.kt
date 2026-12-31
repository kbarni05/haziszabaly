package hu.haziszabaly.app.net

import com.google.zxing.BarcodeFormat
import com.google.zxing.EncodeHintType
import com.google.zxing.qrcode.QRCodeWriter

object QrSvg {
    fun generate(content: String): String {
        val hints = mapOf(
            EncodeHintType.MARGIN to 1,
            EncodeHintType.CHARACTER_SET to "UTF-8"
        )
        val matrix = QRCodeWriter().encode(content, BarcodeFormat.QR_CODE, 0, 0, hints)
        val w = matrix.width
        val h = matrix.height
        val sb = StringBuilder(w * h * 6)
        sb.append("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 $w $h\" shape-rendering=\"crispEdges\">")
        sb.append("<rect width=\"$w\" height=\"$h\" fill=\"#FFFDF8\"/>")
        sb.append("<path fill=\"#171513\" d=\"")
        for (y in 0 until h) {
            for (x in 0 until w) {
                if (matrix.get(x, y)) {
                    sb.append("M$x,${y}h1v1h-1z")
                }
            }
        }
        sb.append("\"/></svg>")
        return sb.toString()
    }
}
