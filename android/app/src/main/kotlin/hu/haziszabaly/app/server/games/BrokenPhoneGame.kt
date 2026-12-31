package hu.haziszabaly.app.server.games

import hu.haziszabaly.app.server.GameContent
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit
import kotlin.math.min

class BrokenPhoneGame(
    private val content: GameContent,
    private val helpers: GameHelpers
) : GameEngine {

    companion object {
        val META = GameMeta(
            id = "broken-phone",
            title = "Törött telefon",
            subtitle = "Rajz–tipp lánc (Gartic / Telestrations)",
            tagline = "Írj egy elborult mondatot, add tovább rajzolásra, aztán tippelésre — a végén megnézzük, mi lett belőle.",
            minPlayers = 3,
            maxPlayers = 10,
            recommended = "3–10 fő",
            accent = "vermilion",
            shotsRule = "A lánc végén megszavazzátok, ki törte el legdurvábban a füzetet — ő iszik egy felest!",
            rules = listOf(
                "Mindenki ír egy elborult magyar mondatot (vagy kérhet 1 gombnyomással kész ötletet).",
                "A füzetek körbejárnak: hol rajzolnod kell az előző tipp alapján, hol meg kell tippelned az előző rajzot.",
                "A végén együtt végigpörgetjük az összes füzetet — ahol totál szétesett a lánc, ott repül a feles!"
            )
        )
    }

    private data class ChainEntry(val type: String, val authorId: String, val content: String?)
    private data class Chain(val ownerId: String, val entries: MutableList<ChainEntry> = mutableListOf())

    private val scheduler = Executors.newSingleThreadScheduledExecutor()
    private var timerTask: ScheduledFuture<*>? = null
    private var phaseDeadline: Long? = null

    private val playerIds = helpers.getPlayers().filter { it.connected }.map { it.id }
    private val totalSteps = min(playerIds.size, 6)
    private val chains = playerIds.map { Chain(it) }

    private var phase = "step"
    private var stepIndex = 0
    private val submitted = mutableMapOf<String, String?>()
    private var galleryIndex = 0
    private val breakerVotes = mutableMapOf<String, String>()
    private val scoredChains = mutableSetOf<Int>()

    init {
        startStep(0)
    }

    private fun clearTimer() {
        timerTask?.cancel(false)
        timerTask = null
        phaseDeadline = null
    }

    private fun setTimer(ms: Long, block: () -> Unit) {
        clearTimer()
        phaseDeadline = System.currentTimeMillis() + ms
        timerTask = scheduler.schedule({
            helpers.withLock {
                timerTask = null
                phaseDeadline = null
                block()
            }
        }, ms, TimeUnit.MILLISECONDS)
    }

    private fun stepMode(idx: Int = stepIndex): String = when {
        idx == 0 -> "write"
        idx % 2 == 1 -> "draw"
        else -> "guess"
    }

    private fun chainIndexFor(playerId: String, idx: Int = stepIndex): Int {
        val pIdx = playerIds.indexOf(playerId)
        if (pIdx < 0 || chains.isEmpty()) return -1
        return (pIdx + idx) % chains.size
    }

    private fun activePlayers() = helpers.getPlayers().filter { it.connected && it.id in playerIds }

    private fun startStep(idx: Int) {
        clearTimer()
        if (idx >= totalSteps) {
            phase = "gallery"
            galleryIndex = 0
            breakerVotes.clear()
            helpers.broadcast()
            return
        }
        phase = "step"
        stepIndex = idx
        submitted.clear()
        val ms = if (stepMode(idx) == "draw") 60_000L else 40_000L
        setTimer(ms) { commitStep() }
        helpers.broadcast()
    }

    private fun commitStep() {
        clearTimer()
        val mode = stepMode(stepIndex)
        for (pid in playerIds) {
            val cIdx = chainIndexFor(pid, stepIndex)
            if (cIdx < 0) continue
            val value = if (pid in submitted) {
                submitted[pid]
            } else {
                when (mode) {
                    "draw" -> null
                    "write" -> content.brokenPhoneIdeas.random()
                    else -> "(fogalmam sincs, mi ez)"
                }
            }
            chains[cIdx].entries.add(ChainEntry(if (mode == "draw") "draw" else "text", pid, value))
        }
        startStep(stepIndex + 1)
    }

    override fun onAction(playerId: String, action: String, payload: JSONObject): ActionResult {
        val playersAll = helpers.getPlayers()
        val me = playersAll.find { it.id == playerId } ?: return ActionResult(false)

        if (action == "submit_step" && phase == "step") {
            val mode = stepMode(stepIndex)
            if (mode == "draw") {
                val img = payload.optString("imageData", "")
                if (img.isNotEmpty() && !img.startsWith("data:image/")) return ActionResult(false, "Érvénytelen rajz.")
                if (img.length > 500_000) return ActionResult(false, "Túl nagy rajz.")
                submitted[playerId] = img.ifEmpty { null }
            } else {
                val text = payload.optString("text", "").trim().replace(Regex("\\s+"), " ").take(80)
                if (text.length < 2) return ActionResult(false, "Írj egy rövid mondatot!")
                submitted[playerId] = text
            }
            if (activePlayers().all { it.id in submitted }) commitStep() else helpers.broadcast()
            return ActionResult(true)
        }

        if (action == "vote_breaker" && phase == "gallery") {
            val targetId = payload.optString("authorId", "")
            if (playersAll.none { it.id == targetId }) return ActionResult(false)
            breakerVotes[playerId] = targetId
            helpers.broadcast()
            return ActionResult(true)
        }

        if (action == "force_next" && me.isHost && phase == "step") {
            commitStep()
            return ActionResult(true)
        }

        if (action == "next_chain" && phase == "gallery" && me.isHost) {
            if (galleryIndex !in scoredChains && breakerVotes.isNotEmpty()) {
                scoredChains.add(galleryIndex)
                val counts = mutableMapOf<String, Int>()
                for (tid in breakerVotes.values) counts[tid] = (counts[tid] ?: 0) + 1
                val topId = counts.maxByOrNull { it.value }?.key
                chains.getOrNull(galleryIndex)?.entries?.forEach { e ->
                    if (e.authorId != topId) helpers.addScore(e.authorId, 1)
                }
            }
            if (galleryIndex + 1 >= chains.size) {
                phase = "game_over"
            } else {
                galleryIndex += 1
                breakerVotes.clear()
            }
            helpers.broadcast()
            return ActionResult(true)
        }

        return ActionResult(false)
    }

    private fun entryToJson(e: ChainEntry) = JSONObject().apply {
        put("type", e.type)
        put("authorId", e.authorId)
        put("content", e.content ?: JSONObject.NULL)
    }

    private fun commonView(): JSONObject {
        val chainJson = if (phase == "gallery") {
            chains.getOrNull(galleryIndex)?.let { c ->
                JSONObject().apply {
                    put("ownerId", c.ownerId)
                    put("entries", JSONArray().apply { c.entries.forEach { put(entryToJson(it)) } })
                }
            } ?: JSONObject.NULL
        } else JSONObject.NULL

        val countsObj = JSONObject()
        if (phase == "gallery") {
            val map = mutableMapOf<String, Int>()
            for (tid in breakerVotes.values) map[tid] = (map[tid] ?: 0) + 1
            for ((k, v) in map) countsObj.put(k, v)
        }

        return JSONObject().apply {
            put("phase", phase)
            put("deadline", phaseDeadline ?: JSONObject.NULL)
            put("stepIndex", stepIndex)
            put("totalSteps", totalSteps)
            put("stepMode", stepMode(stepIndex))
            put("submittedCount", submitted.size)
            put("expectedCount", activePlayers().size)
            put("galleryIndex", galleryIndex)
            put("totalChains", chains.size)
            put("currentChain", chainJson)
            put("breakerCounts", countsObj)
        }
    }

    override fun getPlayerView(playerId: String): JSONObject {
        val cIdx = chainIndexFor(playerId, stepIndex)
        val prev = if (phase == "step" && cIdx >= 0) chains[cIdx].entries.lastOrNull() else null
        val ideaIdx = (stepIndex + Math.abs(playerId.hashCode()) + (System.currentTimeMillis() / 60000L).toInt()) % content.brokenPhoneIdeas.size
        return commonView().apply {
            put("hasSubmitted", playerId in submitted)
            put("prevEntry", prev?.let { entryToJson(it) } ?: JSONObject.NULL)
            put("randomIdea", content.brokenPhoneIdeas[ideaIdx.coerceAtLeast(0)])
            put("myBreakerVote", breakerVotes[playerId] ?: JSONObject.NULL)
        }
    }

    override fun getHostView(): JSONObject = commonView()

    override fun cleanup() {
        clearTimer()
        scheduler.shutdownNow()
    }
}
