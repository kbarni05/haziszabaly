package hu.haziszabaly.app.net

import java.net.Inet4Address
import java.net.NetworkInterface

data class LanCandidate(
    val name: String,
    val address: String,
    val isWifi: Boolean,
    val score: Int
)

object LanUtils {
    private val WIFI_REGEX = Regex("(wlan|ap|swlan|wifi|softap|eth)", RegexOption.IGNORE_CASE)
    private val IGNORE_REGEX = Regex("(rmnet|ccmni|tun|tap|ppp|dummy|lo)", RegexOption.IGNORE_CASE)

    fun getLanAddresses(): List<LanCandidate> {
        val result = mutableListOf<LanCandidate>()
        try {
            val interfaces = NetworkInterface.getNetworkInterfaces() ?: return emptyList()
            for (iface in interfaces) {
                if (!iface.isUp || iface.isLoopback) continue
                val name = iface.name ?: ""
                if (IGNORE_REGEX.containsMatchIn(name)) continue
                for (addr in iface.inetAddresses) {
                    if (addr !is Inet4Address || addr.isLoopbackAddress) continue
                    val ip = addr.hostAddress ?: continue
                    if (ip.startsWith("169.254.")) continue

                    val isPrivate = ip.startsWith("192.168.") ||
                        ip.startsWith("10.") ||
                        Regex("^172\\.(1[6-9]|2\\d|3[0-1])\\.").containsMatchIn(ip)
                    val isWifi = WIFI_REGEX.containsMatchIn(name)

                    var score = 0
                    if (isPrivate) score += 50
                    if (isWifi) score += 40
                    if (ip.startsWith("192.168.")) score += 15
                    result.add(LanCandidate(name, ip, isWifi, score))
                }
            }
        } catch (_: Exception) {
        }
        return result.sortedByDescending { it.score }
    }

    fun getPrimaryLanIp(): String {
        return getLanAddresses().firstOrNull()?.address ?: "127.0.0.1"
    }
}
