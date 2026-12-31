package hu.haziszabaly.app.server.games

import hu.haziszabaly.app.server.GameContent
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit

class HeadsUpGame(
    private val content: GameContent,
    private val helpers: GameHelpers
) : GameEngine {

    companion object {
        val META = GameMeta(
            id = "heads-up",
            title = "Homlokra!",
            subtitle = "60 mp-es homlokos mutogatás és körülírás",
            tagline = "Tartsd a telefont a homlokodhoz! A többiek mutogatnak és körülírnak — pörögj 60 másodpercig!",
            minPlayers = 2,
            maxPlayers = 10,
            recommended = "2–10 fő",
            accent = "vermilion",
            shotsRule = "Minden passzolt kártya 1 korty! A legkevesebb pontot szerző játékos a végén iszik egy felest!",
            rules = listOf(
                "Az aktív játékos választ egy paklit, majd a homlokához emeli a telefonját (60 másodperc).",
                "A többiek körülírják vagy elmutogatják a szót — jobb oldal/bólintás: TALÁLT (+1), bal oldal: PASSZ (1 korty).",
                "Mindenki sorra kerül egyszer; a legkevesebb pontot gyűjtő játékos a végén iszik egy felest!"
            )
        )
    }

    private val scheduler = Executors.newSingleThreadScheduledExecutor()
    private var timerTask: ScheduledFuture<*>? = null
    private var phaseDeadline: Long? = null

    private val playerOrder = helpers.getPlayers().filter { it.connected }.map { it.id }
    private var phase = "pick_deck"
    private var turnIndex = 0
    private var selectedDeckId = content.headsUpDecks.first().id
    private var cardQueue = listOf<String>()
    private var cardPtr = 0
    private var currentCard: String? = null
    private val turnCorrect = mutableListOf<String>()
    private val turnSkipped = mutableListOf<String>()
    private val turnScores = mutableMapOf<String, Pair<Int, Int>>()
    private var lastSummary: JSONObject? = null

    private fun clearTimer() {
        timerTask?.cancel(false)
        timerTask = null
        phaseDeadline = null
    }

    private fun currentPlayerId(): String? = playerOrder.getOrNull(turnIndex)

    private fun nextCard() {
        if (cardPtr >= cardQueue.size) {
            val deck = content.headsUpDecks.find { it.id == selectedDeckId } ?: content.headsUpDecks.first()
            cardQueue = deck.cards.shuffled()
            cardPtr = 0
        }
        currentCard = cardQueue[cardPtr++]
    }

    private fun finishTurn() {
        if (phase != "playing") return
        clearTimer()
        val pid = currentPlayerId()
        val c = turnCorrect.size
        val s = turnSkipped.size
        if (pid != null) {
            turnScores[pid] = c to s
            if (c > 0) helpers.addScore(pid, c)
        }
        lastSummary = JSONObject().apply {
            put("playerId", pid ?: JSONObject.NULL)
            put("correctCount", c)
            put("skippedCount", s)
            put("correctCards", JSONArray(turnCorrect))
            put("skippedCards", JSONArray(turnSkipped))
        }
        currentCard = null
        phase = "turn_result"
        helpers.broadcast()
    }

    override fun onAction(playerId: String, action: String, payload: JSONObject): ActionResult {
        val me = helpers.getPlayers().find { it.id == playerId } ?: return ActionResult(false)
        val activeId = currentPlayerId()

        if (action == "select_deck" && phase == "pick_deck") {
            if (playerId != activeId && !me.isHost) return ActionResult(false)
            val did = payload.optString("deckId", "")
            if (content.headsUpDecks.any { it.id == did }) {
                selectedDeckId = did
                helpers.broadcast()
                return ActionResult(true)
            }
            return ActionResult(false)
        }

        if (action == "start_turn" && phase == "pick_deck") {
            if (playerId != activeId && !me.isHost) return ActionResult(false, "A soron következő játékos vagy a házigazda indíthatja!")
            val deck = content.headsUpDecks.find { it.id == selectedDeckId } ?: content.headsUpDecks.first()
            cardQueue = deck.cards.shuffled()
            cardPtr = 0
            turnCorrect.clear()
            turnSkipped.clear()
            nextCard()
            phase = "playing"
            phaseDeadline = System.currentTimeMillis() + 60_000L
            timerTask = scheduler.schedule({
                helpers.withLock {
                    timerTask = null
                    phaseDeadline = null
                    finishTurn()
                }
            }, 60_000L, TimeUnit.MILLISECONDS)
            helpers.broadcast()
            return ActionResult(true)
        }

        if ((action == "card_correct" || action == "card_skip") && phase == "playing") {
            if (playerId != activeId && !me.isHost) return ActionResult(false)
            currentCard?.let { card ->
                if (action == "card_correct") turnCorrect.add(card) else turnSkipped.add(card)
            }
            nextCard()
            helpers.broadcast()
            return ActionResult(true)
        }

        if (action == "force_next" && me.isHost && phase == "playing") {
            finishTurn()
            return ActionResult(true)
        }

        if (action == "next_turn" && phase == "turn_result") {
            if (!me.isHost && playerId != activeId) return ActionResult(false)
            turnIndex += 1
            if (turnIndex >= playerOrder.size) {
                phase = "game_over"
            } else {
                phase = "pick_deck"
                lastSummary = null
            }
            helpers.broadcast()
            return ActionResult(true)
        }

        return ActionResult(false)
    }

    private fun commonView(): JSONObject {
        val lowestIds = if (phase == "game_over" && turnScores.isNotEmpty()) {
            val minPts = turnScores.values.minOf { it.first }
            turnScores.filterValues { it.first == minPts }.keys.toList()
        } else emptyList()

        val decksArr = JSONArray()
        for (d in content.headsUpDecks) {
            decksArr.put(JSONObject().put("id", d.id).put("title", d.title).put("count", d.cards.size))
        }

        return JSONObject().apply {
            put("phase", phase)
            put("deadline", phaseDeadline ?: JSONObject.NULL)
            put("turnIndex", turnIndex)
            put("totalTurns", playerOrder.size)
            put("activePlayerId", currentPlayerId() ?: JSONObject.NULL)
            put("decks", decksArr)
            put("selectedDeckId", selectedDeckId)
            put("currentCard", if (phase == "playing") currentCard ?: JSONObject.NULL else JSONObject.NULL)
            put("liveCorrect", turnCorrect.size)
            put("liveSkipped", turnSkipped.size)
            put("turnSummary", if (phase == "turn_result") lastSummary ?: JSONObject.NULL else JSONObject.NULL)
            put("lowestPlayerIds", JSONArray(lowestIds))
        }
    }

    override fun getPlayerView(playerId: String) = commonView().apply {
        put("isMyTurn", playerId == currentPlayerId())
    }

    override fun getHostView() = commonView()

    override fun cleanup() {
        clearTimer()
        scheduler.shutdownNow()
    }
}
