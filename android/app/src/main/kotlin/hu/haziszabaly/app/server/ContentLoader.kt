package hu.haziszabaly.app.server

import android.content.Context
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

data class GameContent(
    val coverStoryBoards: List<CoverBoard>,
    val dialInSpectrums: List<Pair<String, String>>,
    val counterfeitPrompts: List<String>,
    val estimationQuestions: List<EstimationQuestion>,
    val clockTargetsMs: List<Long>,
    val nerveLabels: List<String>
)

object ContentLoader {
    @Volatile
    private var cached: GameContent? = null

    fun load(context: Context): GameContent {
        cached?.let { return it }
        val text = context.assets.open("content.json").bufferedReader(Charsets.UTF_8).use { it.readText() }
        val root = JSONObject(text)

        val boardsArr = root.getJSONArray("coverStoryBoards")
        val boards = (0 until boardsArr.length()).map { i ->
            val o = boardsArr.getJSONObject(i)
            val itemsArr = o.getJSONArray("items")
            val items = (0 until itemsArr.length()).map { j -> itemsArr.getString(j) }
            CoverBoard(o.getString("id"), o.getString("title"), items)
        }

        val specArr = root.getJSONArray("dialInSpectrums")
        val spectrums = (0 until specArr.length()).map { i ->
            val pair = specArr.getJSONArray(i)
            pair.getString(0) to pair.getString(1)
        }

        val promptsArr = root.getJSONArray("counterfeitPrompts")
        val prompts = (0 until promptsArr.length()).map { i -> promptsArr.getString(i) }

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

        val nerveArr = root.getJSONArray("nerveLabels")
        val nerves = (0 until nerveArr.length()).map { i -> nerveArr.getString(i) }

        val loaded = GameContent(boards, spectrums, prompts, questions, clocks, nerves)
        cached = loaded
        return loaded
    }
}
