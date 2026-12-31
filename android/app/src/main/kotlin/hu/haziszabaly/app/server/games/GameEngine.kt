package hu.haziszabaly.app.server.games

import org.json.JSONArray
import org.json.JSONObject

data class GameMeta(
    val id: String,
    val title: String,
    val subtitle: String,
    val tagline: String,
    val minPlayers: Int,
    val maxPlayers: Int,
    val recommended: String,
    val accent: String,
    val rules: List<String>,
    val shotsRule: String = ""
) {
    fun toJson(): JSONObject = JSONObject().apply {
        put("id", id)
        put("title", title)
        put("subtitle", subtitle)
        put("tagline", tagline)
        put("minPlayers", minPlayers)
        put("maxPlayers", maxPlayers)
        put("recommended", recommended)
        put("accent", accent)
        put("shotsRule", shotsRule)
        put("rules", JSONArray(rules))
    }
}

data class StampInfo(
    val shape: String,
    val colorId: String,
    val hex: String
) {
    fun toJson(): JSONObject = JSONObject().apply {
        put("shape", shape)
        put("colorId", colorId)
        put("hex", hex)
    }
}

data class PlayerSnapshot(
    val id: String,
    val name: String,
    val stamp: StampInfo,
    val score: Int,
    val isHost: Boolean,
    val connected: Boolean
)

data class ActionResult(
    val ok: Boolean,
    val error: String? = null
)

interface GameHelpers {
    fun broadcast()
    fun addScore(playerId: String, delta: Int)
    fun getPlayers(): List<PlayerSnapshot>
    fun endGame()
    fun withLock(block: () -> Unit)
}

interface GameEngine {
    fun onAction(playerId: String, action: String, payload: JSONObject): ActionResult
    fun getPlayerView(playerId: String): JSONObject
    fun getHostView(): JSONObject
    fun cleanup()
}
