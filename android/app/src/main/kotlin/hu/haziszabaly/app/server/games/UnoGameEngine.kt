package hu.haziszabaly.app.server.games

import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.max

class UnoGameEngine(
    private val variant: String, // "no-mercy" | "flip" | "all-wild"
    private val helpers: GameHelpers
) : GameEngine {

    companion object {
        val NO_MERCY_META = GameMeta(
            id = "uno-no-mercy",
            title = "UNO: Kegyelem nélkül",
            subtitle = "Show ’Em No Mercy — 25 lap = kiesés!",
            tagline = "Halmozható +2/+4/+6/+10 büntetések, 7-0 kézcserék, Szín kidobása — aki eléri a 25 lapot, azonnal kiesik!",
            minPlayers = 2,
            maxPlayers = 10,
            recommended = "2–10 fő",
            accent = "vermilion",
            shotsRule = "Aki eléri a 25 lapot és kiesik (vagy a legtöbb lappal marad a végén), iszik egy felest! Ha elfelejtesz UNO-t kiáltani és lefülelnek: 1 korty!",
            rules = listOf(
                "25 lapos Kegyelmi szabály: ha bármikor 25 vagy több lap lesz a kezedben, azonnal KIESEL a körből!",
                "Halmozás: +2, +4, +6, +10 lapokra egyenlő vagy nagyobb értékű húzókártyát tehetsz bármilyen színben — a büntetés összeadódik!",
                "7-es = kötelező kézcsere egy választott játékossal · 0-s = mindenki továbbadja a kezét a kör irányába!",
                "Különleges lapok: Szín kidobása (minden azonos színű lapodat egyszerre dobod!), Mindenki kimarad (újra te jössz!), +6 és +10 Joker!"
            )
        )

        val FLIP_META = GameMeta(
            id = "uno-flip",
            title = "UNO Flip!",
            subtitle = "Kétoldalas Világos / Sötét pakli",
            tagline = "Minden kártyának két oldala van! Egyetlen FLIP! kártya átfordítja az egész asztalt a brutális Sötét oldalra.",
            minPlayers = 2,
            maxPlayers = 10,
            recommended = "2–10 fő",
            accent = "cobalt",
            shotsRule = "Aki Sötét oldalon +5-öt vagy Színhúzót nyel be, iszik 1 kortyot! A kör végén a legtöbb lappal maradó játékos iszik egy felest!",
            rules = listOf(
                "Világos oldal (piros, kék, zöld, sárga): +1, Kimarad, Fordít, FLIP!, Joker és Joker +2.",
                "Amikor bárki FLIP! lapot tesz le, az egész pakli és MINDENKI keze 3D-ben átfordul a Sötét oldalra (és vissza)!",
                "Sötét oldal (magenta, pávakék, lila, narancs): +5 lap, Mindenki kimarad (azonnal újra te jössz!), és Joker Színhúzó (addig húzol, amíg meg nem jön a kért szín!).",
                "Ne felejts el UNO!-t nyomni az utolsó lapodnál, különben bárki lefülelhet +2 lapért!"
            )
        )

        val ALL_WILD_META = GameMeta(
            id = "uno-all-wild",
            title = "UNO: Csak Joker!",
            subtitle = "All Wild — nincs szín, csak káosz",
            tagline = "Minden egyes lap Joker! Bármit bármire letehetsz — Célzott +2, Dupla kimarad és Kötelező kézcsere!",
            minPlayers = 2,
            maxPlayers = 10,
            recommended = "2–10 fő",
            accent = "ochre",
            shotsRule = "Ha valaki Célzott +2-vel direkt rád lő, 1 korty! A kör végén a legtöbb lappal maradó játékos iszik egy felest!",
            rules = listOf(
                "Nincs szín- vagy számegyeztetés: a saját körödben BÁRMELYIK kártyádat kijátszhatod a kezedből!",
                "Célzott +2: kiválaszthatod, pontosan KINEK adj 2 büntetőlapot az asztalnál.",
                "Dupla kimarad: egyszerre a következő KÉT játékost ugorja át!",
                "Kötelező kézcsere: kiválasztasz egy játékost és teljesen elcseréled vele a kezedet — akár az utolsó lapja előtt!"
            )
        )

        private val LIGHT_COLORS = listOf("red", "blue", "green", "yellow")
        private val DARK_COLORS = listOf("pink", "teal", "purple", "orange")
        private val COLOR_HU = mapOf(
            "red" to "Piros", "blue" to "Kék", "green" to "Zöld", "yellow" to "Sárga",
            "pink" to "Magenta", "teal" to "Pávakék", "purple" to "Lila", "orange" to "Narancs",
            "wild" to "Joker"
        )
    }

    private data class Face(val color: String, val kind: String, val label: String, val drawVal: Int = 0)
    private data class Card(val id: String, val light: Face, val dark: Face)

    private var uidSeq = 1
    private val order = helpers.getPlayers().filter { it.connected }.map { it.id }
    private val drawPile = ArrayDeque<Card>()
    private val discardPile = mutableListOf<Card>()
    private val hands = LinkedHashMap<String, MutableList<Card>>()

    private var phase = "playing"
    private var side = "light"
    private var flipCount = 0
    private val eliminatedIds = mutableSetOf<String>()
    private var turnIdx = 0
    private var direction = 1
    private var activeColor = if (variant == "all-wild") "wild" else "red"
    private var pendingDraw = 0
    private var minStackVal = 0
    private val unoCalledIds = mutableSetOf<String>()
    private var winnerId: String? = null
    private var winReason = ""
    private var lastEvent = "A pakli megkeverve — indul a menet!"
    private var lastEffect: String? = null
    private var eventSeq = 1

    init {
        for (pid in order) hands[pid] = mutableListOf()
        buildDeck().forEach { drawPile.addLast(it) }
        repeat(7) {
            for (pid in order) hands[pid]?.add(drawOne())
        }
        var starter = drawOne()
        if (variant != "all-wild") {
            var guard = 0
            while (faceOf(starter).color == "wild" && guard++ < 25) {
                drawPile.addFirst(starter)
                starter = drawOne()
            }
        }
        discardPile.add(starter)
        activeColor = if (variant == "all-wild") "wild" else faceOf(starter).color
    }

    private fun buildDeck(): List<Card> {
        val list = mutableListOf<Card>()
        fun pushSingle(f: Face) {
            list.add(Card("c_${uidSeq++}", f, f))
        }

        if (variant == "no-mercy") {
            for (c in LIGHT_COLORS) {
                for (n in 0..9) {
                    pushSingle(Face(c, "num", n.toString(), 0))
                    pushSingle(Face(c, "num", n.toString(), 0))
                }
                repeat(2) {
                    pushSingle(Face(c, "skip", "⊘", 0))
                    pushSingle(Face(c, "reverse", "⇄", 0))
                    pushSingle(Face(c, "draw2", "+2", 2))
                    pushSingle(Face(c, "draw4", "+4", 4))
                    pushSingle(Face(c, "discard_all", "ALL", 0))
                    pushSingle(Face(c, "skip_all", "⊘⊘", 0))
                }
            }
            repeat(4) {
                pushSingle(Face("wild", "wild_reverse_draw4", "⇄+4", 4))
                pushSingle(Face("wild", "wild_draw6", "+6", 6))
                pushSingle(Face("wild", "wild_draw10", "+10", 10))
                pushSingle(Face("wild", "wild", "W", 0))
            }
            return list.shuffled()
        }

        if (variant == "flip") {
            val lightFaces = mutableListOf<Face>()
            val darkFaces = mutableListOf<Face>()
            for (c in LIGHT_COLORS) {
                for (n in 1..9) {
                    lightFaces.add(Face(c, "num", n.toString(), 0))
                    lightFaces.add(Face(c, "num", n.toString(), 0))
                }
                repeat(2) {
                    lightFaces.add(Face(c, "draw1", "+1", 1))
                    lightFaces.add(Face(c, "skip", "⊘", 0))
                    lightFaces.add(Face(c, "reverse", "⇄", 0))
                    lightFaces.add(Face(c, "flip", "FLIP", 0))
                }
            }
            repeat(4) {
                lightFaces.add(Face("wild", "wild", "W", 0))
                lightFaces.add(Face("wild", "wild_draw2", "+2", 2))
            }

            for (c in DARK_COLORS) {
                for (n in 1..9) {
                    darkFaces.add(Face(c, "num", n.toString(), 0))
                    darkFaces.add(Face(c, "num", n.toString(), 0))
                }
                repeat(2) {
                    darkFaces.add(Face(c, "draw5", "+5", 5))
                    darkFaces.add(Face(c, "skip_all", "⊘⊘", 0))
                    darkFaces.add(Face(c, "reverse", "⇄", 0))
                    darkFaces.add(Face(c, "flip", "FLIP", 0))
                }
            }
            repeat(4) {
                darkFaces.add(Face("wild", "wild", "W", 0))
                darkFaces.add(Face("wild", "wild_draw_color", "+SZÍN", 0))
            }

            val shDark = darkFaces.shuffled()
            for (i in lightFaces.indices) {
                list.add(Card("c_${uidSeq++}", lightFaces[i], shDark[i % shDark.size]))
            }
            return list.shuffled()
        }

        // all-wild
        repeat(56) { pushSingle(Face("wild", "wild", "W", 0)) }
        repeat(8) { pushSingle(Face("wild", "wild_skip", "⊘", 0)) }
        repeat(8) { pushSingle(Face("wild", "wild_reverse", "⇄", 0)) }
        repeat(8) { pushSingle(Face("wild", "wild_draw2", "+2", 2)) }
        repeat(6) { pushSingle(Face("wild", "wild_target_draw2", "🎯+2", 2)) }
        repeat(6) { pushSingle(Face("wild", "wild_swap", "SWAP", 0)) }
        repeat(4) { pushSingle(Face("wild", "wild_skip2", "⊘×2", 0)) }
        repeat(4) { pushSingle(Face("wild", "wild_draw4", "+4", 4)) }
        return list.shuffled()
    }

    private fun faceOf(c: Card): Face = if (side == "dark") c.dark else c.light

    private fun validColors(): List<String> = when {
        variant == "all-wild" -> emptyList()
        side == "dark" -> DARK_COLORS
        else -> LIGHT_COLORS
    }

    private fun playerName(pid: String): String =
        helpers.getPlayers().find { it.id == pid }?.name ?: "Játékos"

    private fun setEvent(text: String, effect: String? = null) {
        lastEvent = text
        lastEffect = effect
        eventSeq += 1
    }

    private fun refillDrawPile() {
        if (drawPile.isNotEmpty()) return
        if (discardPile.size <= 1) {
            buildDeck().forEach { drawPile.addLast(it) }
            return
        }
        val top = discardPile.removeAt(discardPile.lastIndex)
        val recycled = discardPile.shuffled()
        discardPile.clear()
        discardPile.add(top)
        recycled.forEach { drawPile.addLast(it) }
    }

    private fun drawOne(): Card {
        refillDrawPile()
        return drawPile.removeLast()
    }

    private fun activeOrder(): List<String> = order.filter { it !in eliminatedIds }

    private fun currentPlayerId(): String? {
        val alive = activeOrder()
        if (alive.isEmpty()) return null
        val idx = ((turnIdx % alive.size) + alive.size) % alive.size
        turnIdx = idx
        return alive[idx]
    }

    private fun advanceTurn(steps: Int = 1) {
        val alive = activeOrder()
        if (alive.isEmpty()) return
        turnIdx = (((turnIdx + direction * steps) % alive.size) + alive.size) % alive.size
    }

    private fun topCard(): Card? = discardPile.lastOrNull()

    private fun isPlayable(card: Card): Boolean {
        val f = faceOf(card)
        if (variant == "all-wild") return pendingDraw == 0
        if (pendingDraw > 0) {
            return variant == "no-mercy" && f.drawVal > 0 && f.drawVal >= minStackVal
        }
        if (f.color == "wild") return true
        val top = topCard() ?: return true
        val tf = faceOf(top)
        if (f.color == activeColor) return true
        if (f.kind == "num" && tf.kind == "num" && f.label == tf.label) return true
        if (f.kind != "num" && f.kind == tf.kind) return true
        return false
    }

    private fun checkElimination(pid: String): Boolean {
        if (variant != "no-mercy") return false
        val hand = hands[pid] ?: return false
        if (hand.size >= 25) {
            eliminatedIds.add(pid)
            hand.forEach { drawPile.addFirst(it) }
            hand.clear()
            val alive = activeOrder()
            if (alive.size == 1) {
                finishGame(alive[0], "${playerName(pid)} elérte a 25 lapot és KIESETT! ${playerName(alive[0])} maradt talpon utolsóként!")
                return true
            }
            setEvent("KIESÉS! ${playerName(pid)} elérte a 25 lapot — nincs kegyelem!", "ko")
            return true
        }
        return false
    }

    private fun finishGame(winId: String, reason: String) {
        phase = "game_over"
        winnerId = winId
        winReason = reason
        setEvent(reason, "win")

        helpers.addScore(winId, 5)
        val others = order.filter { it != winId && it !in eliminatedIds }
            .sortedBy { hands[it]?.size ?: 99 }
        others.getOrNull(0)?.let { helpers.addScore(it, 2) }
        others.getOrNull(1)?.let { helpers.addScore(it, 1) }
        helpers.broadcast()
    }

    override fun onAction(playerId: String, action: String, payload: JSONObject): ActionResult {
        val me = helpers.getPlayers().find { it.id == playerId } ?: return ActionResult(false)
        if (phase != "playing") return ActionResult(false)

        if (action == "call_uno") {
            val h = hands[playerId] ?: return ActionResult(false)
            if (h.size <= 2 && playerId !in eliminatedIds) {
                unoCalledIds.add(playerId)
                setEvent("${me.name} felkiáltott: UNO!", "uno")
                helpers.broadcast()
                return ActionResult(true)
            }
            return ActionResult(false, "UNO-t csak 1 vagy 2 lappal a kezedben kiálthatsz!")
        }

        if (action == "catch_uno") {
            val targetId = payload.optString("targetId", "")
            if (targetId == playerId) return ActionResult(false)
            val tHand = hands[targetId]
            if (tHand != null && tHand.size == 1 && targetId !in unoCalledIds && targetId !in eliminatedIds) {
                tHand.add(drawOne())
                tHand.add(drawOne())
                setEvent("LEFÜLELVE! ${me.name} rajtakapta ${playerName(targetId)} játékost — +2 büntetőlap!", "big_draw")
                checkElimination(targetId)
                helpers.broadcast()
                return ActionResult(true)
            }
            return ActionResult(false, "Most senkit sem lehet lefülelni.")
        }

        if (action == "force_next" && me.isHost) {
            val stuckId = currentPlayerId() ?: return ActionResult(false)
            val hand = hands[stuckId] ?: return ActionResult(false)
            val count = if (pendingDraw > 0) pendingDraw else 1
            pendingDraw = 0
            minStackVal = 0
            repeat(count) { hand.add(drawOne()) }
            unoCalledIds.remove(stuckId)
            val ko = checkElimination(stuckId)
            if (phase == "game_over") return ActionResult(true)
            if (!ko) {
                setEvent("A házigazda átugrotta ${playerName(stuckId)} körét (+$count lap).")
                advanceTurn(1)
            }
            helpers.broadcast()
            return ActionResult(true)
        }

        if (playerId != currentPlayerId()) return ActionResult(false, "Most nem te jössz!")

        if (action == "draw_card") {
            val hand = hands[playerId] ?: return ActionResult(false)
            if (pendingDraw > 0) {
                val count = pendingDraw
                pendingDraw = 0
                minStackVal = 0
                repeat(count) { hand.add(drawOne()) }
                unoCalledIds.remove(playerId)
                val ko = checkElimination(playerId)
                if (phase == "game_over") return ActionResult(true)
                if (!ko) {
                    setEvent("${me.name} felvett $count büntetőlapot!", if (count >= 4) "big_draw" else null)
                    advanceTurn(1)
                }
                helpers.broadcast()
                return ActionResult(true)
            }

            if (variant == "no-mercy") {
                var drawn = 0
                while (drawn < 12) {
                    val c = drawOne()
                    hand.add(c)
                    drawn += 1
                    unoCalledIds.remove(playerId)
                    if (checkElimination(playerId)) {
                        if (phase == "game_over") return ActionResult(true)
                        helpers.broadcast()
                        return ActionResult(true)
                    }
                    if (isPlayable(c)) break
                }
                setEvent("${me.name} húzott $drawn lapot, amíg játszható nem jött.")
                helpers.broadcast()
                return ActionResult(true)
            }

            val c = drawOne()
            hand.add(c)
            unoCalledIds.remove(playerId)
            setEvent("${me.name} húzott egy lapot.")
            if (!isPlayable(c)) advanceTurn(1)
            helpers.broadcast()
            return ActionResult(true)
        }

        if (action == "play_card") {
            val cardId = payload.optString("cardId", "")
            val hand = hands[playerId] ?: return ActionResult(false)
            val idx = hand.indexOfFirst { it.id == cardId }
            if (idx < 0) return ActionResult(false, "Ez a lap nincs a kezedben.")
            val card = hand[idx]
            if (!isPlayable(card)) return ActionResult(false, "Ezt a lapot most nem teheted le!")

            val f = faceOf(card)
            val alive = activeOrder()
            val others = alive.filter { it != playerId }

            var chosenColor = activeColor
            if (f.color == "wild" && variant != "all-wild") {
                val reqColor = payload.optString("chosenColor", "")
                if (reqColor !in validColors()) return ActionResult(false, "Válassz színt a Joker laphoz!")
                chosenColor = reqColor
            } else if (f.color != "wild") {
                chosenColor = f.color
            }

            val needsTarget =
                (variant == "no-mercy" && f.kind == "num" && f.label == "7" && others.isNotEmpty()) ||
                    ((f.kind == "wild_swap" || f.kind == "wild_target_draw2") && others.isNotEmpty())
            var targetId: String? = null
            if (needsTarget) {
                val reqTarget = payload.optString("targetPlayerId", "")
                if (reqTarget !in others) return ActionResult(false, "Válassz egy célpont játékost!")
                targetId = reqTarget
            }

            hand.removeAt(idx)
            discardPile.add(card)
            if (variant != "all-wild") activeColor = chosenColor

            var extraDropped = 0
            if (f.kind == "discard_all") {
                val iter = hand.iterator()
                while (iter.hasNext()) {
                    val item = iter.next()
                    if (faceOf(item).color == f.color) {
                        iter.remove()
                        discardPile.add(item)
                        extraDropped += 1
                    }
                }
            }

            if (hand.size > 1) unoCalledIds.remove(playerId)
            if (hand.isEmpty()) {
                finishGame(playerId, "${me.name} lerakta az utolsó lapját és megnyerte a kört!")
                return ActionResult(true)
            }

            when {
                f.kind == "flip" && variant == "flip" -> {
                    side = if (side == "light") "dark" else "light"
                    flipCount += 1
                    val newTop = faceOf(topCard()!!)
                    activeColor = if (newTop.color == "wild") validColors().first() else newTop.color
                    setEvent("FLIP! ${me.name} átfordította az asztalt a ${if (side == "dark") "SÖTÉT" else "VILÁGOS"} oldalra!", "flip")
                    advanceTurn(1)
                }
                f.kind == "skip_all" -> {
                    setEvent("${me.name} kijátszotta: Mindenki kimarad! Újra ő jön!", "big_draw")
                }
                f.kind == "skip" || f.kind == "wild_skip" -> {
                    setEvent("${me.name} kihagyta a következő játékost!")
                    advanceTurn(2)
                }
                f.kind == "wild_skip2" -> {
                    setEvent("${me.name} DUPLA KIMARADOT játszott ki — ketten ugranak!", "big_draw")
                    advanceTurn(if (alive.size <= 2) 2 else 3)
                }
                f.kind == "reverse" || f.kind == "wild_reverse" -> {
                    if (alive.size == 2) {
                        setEvent("${me.name} megfordította — 2 főnél újra ő jön!")
                    } else {
                        direction *= -1
                        setEvent("${me.name} megfordította a játék irányát!")
                        advanceTurn(1)
                    }
                }
                f.kind == "wild_reverse_draw4" -> {
                    direction *= -1
                    pendingDraw += 4
                    minStackVal = max(minStackVal, 4)
                    setEvent("${me.name}: Fordító +4 (${COLOR_HU[chosenColor]})! Halmozott büntetés: +$pendingDraw", "big_draw")
                    advanceTurn(1)
                }
                variant == "no-mercy" && f.drawVal > 0 -> {
                    pendingDraw += f.drawVal
                    minStackVal = max(minStackVal, f.drawVal)
                    val colNote = if (f.color == "wild") " (${COLOR_HU[chosenColor]})" else ""
                    setEvent("${me.name} ráemelt: +${f.drawVal}$colNote! Halmozott: +$pendingDraw lap!", "big_draw")
                    advanceTurn(1)
                }
                f.kind == "wild_draw_color" -> {
                    advanceTurn(1)
                    val victimId = currentPlayerId()!!
                    val vHand = hands[victimId]!!
                    var cnt = 0
                    while (cnt < 15) {
                        val d = drawOne()
                        vHand.add(d)
                        cnt += 1
                        if (faceOf(d).color == chosenColor) break
                    }
                    unoCalledIds.remove(victimId)
                    setEvent("${me.name}: Joker Színhúzó (${COLOR_HU[chosenColor]})! ${playerName(victimId)} $cnt lapot húzott!", "big_draw")
                    advanceTurn(1)
                }
                f.kind == "wild_target_draw2" && targetId != null -> {
                    val tHand = hands[targetId]!!
                    tHand.add(drawOne())
                    tHand.add(drawOne())
                    unoCalledIds.remove(targetId)
                    setEvent("${me.name} Célzott +2-t adott ${playerName(targetId)} játékosnak!", "big_draw")
                    advanceTurn(1)
                }
                (f.kind == "wild_swap" || (variant == "no-mercy" && f.kind == "num" && f.label == "7")) && targetId != null -> {
                    val otherHand = hands[targetId]!!
                    hands[playerId] = otherHand
                    hands[targetId] = hand
                    unoCalledIds.remove(playerId)
                    unoCalledIds.remove(targetId)
                    setEvent("KÉZCSERE! ${me.name} elcserélte a lapjait ${playerName(targetId)} játékossal!", "swap")
                    advanceTurn(1)
                }
                variant == "no-mercy" && f.kind == "num" && f.label == "0" && alive.size >= 2 -> {
                    val snap = alive.map { hands[it]!! }
                    for (i in alive.indices) {
                        val srcIdx = (((i - direction) % alive.size) + alive.size) % alive.size
                        hands[alive[i]] = snap[srcIdx]
                        unoCalledIds.remove(alive[i])
                    }
                    setEvent("0-ÁS KÖRPASZ! Mindenki továbbadta a teljes kezét!", "swap")
                    advanceTurn(1)
                }
                f.drawVal > 0 -> {
                    advanceTurn(1)
                    val victimId = currentPlayerId()!!
                    val vHand = hands[victimId]!!
                    repeat(f.drawVal) { vHand.add(drawOne()) }
                    unoCalledIds.remove(victimId)
                    setEvent("${me.name}: +${f.drawVal} lap! ${playerName(victimId)} húz és kimarad!", if (f.drawVal >= 4) "big_draw" else null)
                    advanceTurn(1)
                }
                f.kind == "discard_all" -> {
                    setEvent("${me.name} kidobta az összes ${COLOR_HU[f.color]} lapját (${extraDropped + 1} db)!", "discard_all")
                    advanceTurn(1)
                }
                f.color == "wild" && variant != "all-wild" -> {
                    setEvent("${me.name} Jokerrel színt váltott: ${COLOR_HU[chosenColor]}!")
                    advanceTurn(1)
                }
                else -> {
                    val cTxt = if (f.color != "wild") "${COLOR_HU[f.color]} " else ""
                    setEvent("${me.name} kijátszotta: $cTxt${f.label}")
                    advanceTurn(1)
                }
            }

            helpers.broadcast()
            return ActionResult(true)
        }

        return ActionResult(false)
    }

    private fun serializeCard(c: Card): JSONObject {
        val f = faceOf(c)
        return JSONObject().apply {
            put("id", c.id)
            put("color", f.color)
            put("kind", f.kind)
            put("label", f.label)
            put("drawVal", f.drawVal)
        }
    }

    private fun commonView(): JSONObject {
        val seatsArr = JSONArray()
        for (pid in order) {
            val cnt = hands[pid]?.size ?: 0
            val elim = pid in eliminatedIds
            val called = pid in unoCalledIds
            seatsArr.put(JSONObject().apply {
                put("playerId", pid)
                put("cardCount", cnt)
                put("eliminated", elim)
                put("unoCalled", called)
                put("catchable", cnt == 1 && !called && !elim)
            })
        }
        return JSONObject().apply {
            put("variant", variant)
            put("phase", phase)
            put("side", side)
            put("flipCount", flipCount)
            put("currentPlayerId", currentPlayerId() ?: JSONObject.NULL)
            put("direction", direction)
            put("activeColor", activeColor)
            put("validColors", JSONArray(validColors()))
            put("pendingDraw", pendingDraw)
            put("minStackVal", minStackVal)
            put("drawPileCount", drawPile.size)
            put("topCard", topCard()?.let { serializeCard(it) } ?: JSONObject.NULL)
            put("seats", seatsArr)
            put("winnerId", winnerId ?: JSONObject.NULL)
            put("winReason", winReason)
            put("lastEvent", lastEvent)
            put("lastEffect", lastEffect ?: JSONObject.NULL)
            put("eventSeq", eventSeq)
        }
    }

    override fun getPlayerView(playerId: String): JSONObject {
        val myHand = hands[playerId] ?: emptyList()
        val isMyTurn = currentPlayerId() == playerId && phase == "playing"
        val handArr = JSONArray()
        for (c in myHand) {
            handArr.put(serializeCard(c).put("playable", isMyTurn && isPlayable(c)))
        }
        return commonView().apply {
            put("isMyTurn", isMyTurn)
            put("amEliminated", playerId in eliminatedIds)
            put("myUnoCalled", playerId in unoCalledIds)
            put("myHand", handArr)
        }
    }

    override fun getHostView(): JSONObject = commonView()

    override fun cleanup() {}
}
