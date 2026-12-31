package hu.haziszabaly.app.server

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

data class CoverBoard(
    val id: String,
    val title: String,
    val items: List<String>
)

data class EstimationQuestion(
    val q: String,
    val answer: Int,
    val unit: String,
    val note: String
)

data class DrinktionaryEntry(
    val word: String,
    val def: String
)

data class HeadsUpDeck(
    val id: String,
    val title: String,
    val cards: List<String>
)

data class GameContent(
    val coverStoryBoards: List<CoverBoard>,
    val dialInSpectrums: List<Pair<String, String>>,
    val counterfeitPrompts: List<String>,
    val estimationQuestions: List<EstimationQuestion>,
    val clockTargetsMs: List<Long>,
    val nerveLabels: List<String>,
    val mostLikelyPrompts: List<String>,
    val drinktionaryWords: List<DrinktionaryEntry>,
    val impostorPairs: List<Pair<String, String>>,
    val headsUpDecks: List<HeadsUpDeck>,
    val quiplashPrompts: List<String>,
    val brokenPhoneIdeas: List<String>,
    val fishbowlFallbackSlips: List<String>
)

object ContentLoader {
    @Volatile
    private var cached: GameContent? = null

    private fun JSONArray.toStringList(): List<String> = (0 until length()).map { getString(it) }

    fun load(context: Context): GameContent {
        cached?.let { return it }
        val text = context.assets.open("content.json").bufferedReader(Charsets.UTF_8).use { it.readText() }
        val root = JSONObject(text)

        val boardsArr = root.getJSONArray("coverStoryBoards")
        val boards = (0 until boardsArr.length()).map { i ->
            val o = boardsArr.getJSONObject(i)
            CoverBoard(o.getString("id"), o.getString("title"), o.getJSONArray("items").toStringList())
        }

        val specArr = root.getJSONArray("dialInSpectrums")
        val spectrums = (0 until specArr.length()).map { i ->
            val pair = specArr.getJSONArray(i)
            pair.getString(0) to pair.getString(1)
        }

        val prompts = root.getJSONArray("counterfeitPrompts").toStringList()

        val estArr = root.getJSONArray("estimationQuestions")
        val questions = (0 until estArr.length()).map { i ->
            val o = estArr.getJSONObject(i)
            EstimationQuestion(
                q = o.getString("q"),
                answer = o.getInt("answer"),
                unit = o.getString("unit"),
                note = o.getString("note")
            )
        }

        val clockArr = root.getJSONArray("clockTargetsMs")
        val clocks = (0 until clockArr.length()).map { i -> clockArr.getLong(i) }

        val nerves = root.getJSONArray("nerveLabels").toStringList()
        val mostLikely = root.getJSONArray("mostLikelyPrompts").toStringList()

        val drArr = root.getJSONArray("drinktionaryWords")
        val drinkWords = (0 until drArr.length()).map { i ->
            val o = drArr.getJSONObject(i)
            DrinktionaryEntry(o.getString("word"), o.getString("def"))
        }

        val impArr = root.getJSONArray("impostorPairs")
        val impPairs = (0 until impArr.length()).map { i ->
            val pair = impArr.getJSONArray(i)
            pair.getString(0) to pair.getString(1)
        }

        val huArr = root.getJSONArray("headsUpDecks")
        val huDecks = (0 until huArr.length()).map { i ->
            val o = huArr.getJSONObject(i)
            HeadsUpDeck(o.getString("id"), o.getString("title"), o.getJSONArray("cards").toStringList())
        }

        val quip = root.getJSONArray("quiplashPrompts").toStringList()
        val bpIdeas = root.getJSONArray("brokenPhoneIdeas").toStringList()
        val fbSlips = root.getJSONArray("fishbowlFallbackSlips").toStringList()

        val loaded = GameContent(
            boards, spectrums, prompts, questions, clocks, nerves,
            mostLikely, drinkWords, impPairs, huDecks, quip, bpIdeas, fbSlips
        )
        cached = loaded
        return loaded
    }
}
