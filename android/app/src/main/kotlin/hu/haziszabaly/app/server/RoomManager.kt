package hu.haziszabaly.app.server

import hu.haziszabaly.app.server.games.*
import org.json.JSONArray
import org.json.JSONObject
import java.security.SecureRandom

class ClientSocket(
    private val sender: (String) -> Unit,
    private val closer: (String) -> Unit
) {
    var roomCode: String? = null
    var playerId: String? = null
    var role: String? = null // "player" | "host_display"

    fun send(obj: JSONObject) = sender(obj.toString())
    fun close(reason: String) = closer(reason)
}

class RoomManager(private val content: GameContent) {

    companion object {
        private const val CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ"
        val STAMP_SHAPES = listOf("sun", "diamond", "clover", "arch", "star", "eye", "bolt", "wave", "crown", "spiral")
        val STAMP_PALETTE = listOf(
            Triple("vermilion", "#D9422B", "Cinóber"),
            Triple("cobalt", "#1D4ED8", "Kobalt"),
            Triple("forest", "#1E6B45", "Erdőzöld"),
            Triple("ochre", "#C78A16", "Okker"),
            Triple("plum", "#7A2E6D", "Szilva"),
            Triple("teal", "#0F6E78", "Pávakék"),
            Triple("rust", "#A4421F", "Rozsda"),
            Triple("ink", "#262320", "Szén")
        )
        val GAME_METAS = listOf(
            UnoGameEngine.NO_MERCY_META,
            UnoGameEngine.FLIP_META,
            UnoGameEngine.ALL_WILD_META,
            CoverStoryGame.META,
            ImpostorGame.META,
            MostLikelyGame.META,
            DrinktionaryGame.META,
            BrokenPhoneGame.META,
            QuiplashGame.META,
            HeadsUpGame.META,
            FishbowlGame.META,
            DialInGame.META,
            CounterfeitGame.META,
            UnderPressureGame.META
        )
    }

    private data class Player(
        val id: String,
        val token: String,
        var name: String,
        var stamp: StampInfo,
        var score: Int = 0,
        var isHost: Boolean = false,
        var connected: Boolean = true,
        var socket: ClientSocket? = null
    )

    private class Room(val code: String) {
        var lastActivity = System.currentTimeMillis()
        val players = LinkedHashMap<String, Player>()
        val tokens = HashMap<String, String>()
        val hostDisplays = LinkedHashSet<ClientSocket>()
        var selectedGameId = "uno-no-mercy"
        var shotsMode = true
        var game: GameEngine? = null
        var gameId: String? = null
        var gameMeta: GameMeta? = null
    }

    private val lock = Any()
    private val rng = SecureRandom()
    private val rooms = LinkedHashMap<String, Room>()

    private fun randomHex(bytes: Int): String {
        val arr = ByteArray(bytes)
        rng.nextBytes(arr)
        return arr.joinToString("") { "%02x".format(it) }
    }

    private fun generateCode(): String {
        repeat(50) {
            val sb = StringBuilder(4)
            repeat(4) { sb.append(CODE_ALPHABET[rng.nextInt(CODE_ALPHABET.length)]) }
            val code = sb.toString()
            if (code !in rooms) return code
        }
        return randomHex(2).uppercase()
    }

    fun listOpenRoomsJson(): JSONArray = synchronized(lock) {
        val arr = JSONArray()
        for (r in rooms.values) {
            val active = r.players.values.count { it.connected }
            if (r.players.isNotEmpty() || r.hostDisplays.isNotEmpty()) {
                arr.put(JSONObject().apply {
                    put("code", r.code)
                    put("playerCount", r.players.size)
                    put("activeCount", active)
                    put("inGame", r.game != null)
                    put("gameTitle", r.gameMeta?.title ?: JSONObject.NULL)
                })
            }
        }
        arr
    }

    fun gamesListJson(): JSONArray = JSONArray().apply {
        for (m in GAME_METAS) put(m.toJson())
    }

    fun stampsJson(): JSONObject = JSONObject().apply {
        val pal = JSONArray()
        for ((id, hex, name) in STAMP_PALETTE) {
            pal.put(JSONObject().put("id", id).put("hex", hex).put("name", name))
        }
        put("palette", pal)
        put("shapes", JSONArray(STAMP_SHAPES))
    }

    fun handleMessage(socket: ClientSocket, raw: String) = synchronized(lock) {
        val msg = try {
            JSONObject(raw)
        } catch (_: Exception) {
            return@synchronized
        }
        val type = msg.optString("type", "")
        if (type == "ping") {
            socket.send(JSONObject().put("type", "pong").put("ts", System.currentTimeMillis()))
            return@synchronized
        }

        if (type == "create_room") {
            val room = Room(generateCode())
            rooms[room.code] = room
            if (msg.optBoolean("asHostDisplay", false)) {
                attachHostDisplay(room, socket)
                socket.send(JSONObject().put("type", "room_created").put("roomCode", room.code))
                return@synchronized
            }
            val err = joinPlayer(
                room,
                socket,
                msg.optString("name", ""),
                null,
                msg.optString("stampShape", ""),
                msg.optString("stampColor", "")
            )
            if (err != null) {
                rooms.remove(room.code)
                socket.send(JSONObject().put("type", "error").put("message", err))
            }
            return@synchronized
        }

        if (type == "join_room") {
            val code = msg.optString("roomCode", "").trim().uppercase()
            val token = msg.optString("token", "").ifBlank { null }
            val room = rooms[code]
            if (room == null) {
                socket.send(
                    JSONObject()
                        .put("type", "error")
                        .put("message", "Nem található ilyen szobakód. Ellenőrizd a 4 betűt!")
                        .put("clearSession", token != null)
                )
                return@synchronized
            }
            if (msg.optBoolean("asHostDisplay", false)) {
                attachHostDisplay(room, socket)
                return@synchronized
            }
            val err = joinPlayer(
                room,
                socket,
                msg.optString("name", ""),
                token,
                msg.optString("stampShape", ""),
                msg.optString("stampColor", "")
            )
            if (err != null) {
                socket.send(
                    JSONObject()
                        .put("type", "error")
                        .put("message", err)
                        .put("clearSession", token != null)
                )
            }
            return@synchronized
        }

        val room = socket.roomCode?.let { rooms[it] }
        if (room == null) {
            socket.send(JSONObject().put("type", "error").put("message", "A szobakapcsolat megszakadt."))
            return@synchronized
        }
        val pid = socket.playerId

        when (type) {
            "leave_room" -> {
                if (pid != null) leavePlayer(room, pid)
                socket.send(JSONObject().put("type", "left_room"))
            }
            "select_game" -> {
                val p = pid?.let { room.players[it] }
                val gid = msg.optString("gameId", "")
                if (p == null || !p.isHost) {
                    socket.send(JSONObject().put("type", "error").put("message", "Csak a házigazda választhat játékot."))
                } else if (GAME_METAS.none { it.id == gid }) {
                    socket.send(JSONObject().put("type", "error").put("message", "Ismeretlen játék."))
                } else if (room.game != null) {
                    socket.send(JSONObject().put("type", "error").put("message", "Előbb fejezzétek be az aktuális kört."))
                } else {
                    room.selectedGameId = gid
                    room.lastActivity = System.currentTimeMillis()
                    broadcastRoom(room)
                }
            }
            "toggle_shots" -> {
                val p = pid?.let { room.players[it] }
                if (p == null || !p.isHost) {
                    socket.send(JSONObject().put("type", "error").put("message", "Csak a házigazda kapcsolhatja a Buli / Feles módot."))
                } else {
                    room.shotsMode = if (msg.has("enabled")) msg.optBoolean("enabled", !room.shotsMode) else !room.shotsMode
                    room.lastActivity = System.currentTimeMillis()
                    broadcastRoom(room)
                }
            }
            "start_game" -> {
                val opts = msg.optJSONObject("options") ?: JSONObject()
                val err = if (pid != null) startGame(room, pid, opts) else "Csak a házigazda indíthatja a játékot."
                if (err != null) socket.send(JSONObject().put("type", "error").put("message", err))
            }
            "return_lobby" -> {
                val p = pid?.let { room.players[it] }
                if (p == null || !p.isHost) {
                    socket.send(JSONObject().put("type", "error").put("message", "Csak a házigazda léphet vissza a szobába."))
                } else {
                    stopGame(room, null)
                }
            }
            "reset_scores" -> {
                val p = pid?.let { room.players[it] }
                if (p == null || !p.isHost) {
                    socket.send(JSONObject().put("type", "error").put("message", "Csak a házigazda nullázhatja a pontokat."))
                } else {
                    for (pl in room.players.values) pl.score = 0
                    broadcastRoom(room, "A pontszámok nullázva lettek.")
                }
            }
            "kick_player" -> {
                val targetId = msg.optString("targetId", "")
                val err = if (pid != null) kickPlayer(room, pid, targetId) else "Nincs jogosultság."
                if (err != null) socket.send(JSONObject().put("type", "error").put("message", err))
            }
            "game_action" -> {
                val game = room.game
                if (game == null || pid == null) {
                    socket.send(JSONObject().put("type", "error").put("message", "Jelenleg nincs aktív játék."))
                } else {
                    room.lastActivity = System.currentTimeMillis()
                    val res = game.onAction(pid, msg.optString("action", ""), msg.optJSONObject("payload") ?: JSONObject())
                    if (!res.ok && res.error != null) {
                        socket.send(JSONObject().put("type", "error").put("message", res.error))
                    }
                }
            }
        }
    }

    fun handleDisconnect(socket: ClientSocket) = synchronized(lock) {
        val room = socket.roomCode?.let { rooms[it] } ?: return@synchronized
        if (socket.role == "host_display") {
            room.hostDisplays.remove(socket)
            return@synchronized
        }
        val pid = socket.playerId ?: return@synchronized
        val p = room.players[pid] ?: return@synchronized
        if (p.socket !== socket) return@synchronized
        p.connected = false
        p.socket = null
        room.lastActivity = System.currentTimeMillis()
        ensureHost(room)
        broadcastRoom(room)
    }

    fun shutdown() = synchronized(lock) {
        for (r in rooms.values) {
            r.game?.cleanup()
            r.game = null
        }
        rooms.clear()
    }

    private fun assignStamp(room: Room, prefShape: String, prefColor: String): StampInfo {
        val usedShapes = room.players.values.map { it.stamp.shape }.toSet()
        val usedColors = room.players.values.map { it.stamp.colorId }.toSet()

        val shape = if (prefShape in STAMP_SHAPES) prefShape
        else STAMP_SHAPES.firstOrNull { it !in usedShapes } ?: STAMP_SHAPES[room.players.size % STAMP_SHAPES.size]

        val color = STAMP_PALETTE.firstOrNull { it.first == prefColor }
            ?: STAMP_PALETTE.firstOrNull { it.first !in usedColors }
            ?: STAMP_PALETTE[room.players.size % STAMP_PALETTE.size]

        return StampInfo(shape, color.first, color.second)
    }

    private fun joinPlayer(
        room: Room,
        socket: ClientSocket,
        rawName: String,
        token: String?,
        shape: String,
        color: String
    ): String? {
        room.lastActivity = System.currentTimeMillis()
        val cleanName = rawName.trim().replace(Regex("\\s+"), " ").take(18)

        if (token != null && token in room.tokens) {
            val existingId = room.tokens[token]
            val existing = existingId?.let { room.players[it] }
            if (existing != null) {
                if (existing.socket != null && existing.socket !== socket) {
                    try { existing.socket?.close("Átjelentkeztél egy másik fülön.") } catch (_: Exception) {}
                }
                existing.socket = socket
                existing.connected = true
                if (cleanName.isNotEmpty()) existing.name = cleanName
                if (shape.isNotEmpty() || color.isNotEmpty()) {
                    existing.stamp = assignStamp(
                        room,
                        shape.ifEmpty { existing.stamp.shape },
                        color.ifEmpty { existing.stamp.colorId }
                    )
                }
                socket.roomCode = room.code
                socket.playerId = existing.id
                socket.role = "player"
                broadcastRoom(room)
                return null
            }
        }

        if (cleanName.isEmpty()) return "Adj meg egy becenevet a csatlakozáshoz!"
        if (room.players.size >= 10) return "Ez a szoba megtelt (maximum 10 játékos)."
        if (room.game != null) return "A kör már elindult ebben a szobában. Várd meg a végét!"

        var finalName = cleanName
        val lowerNames = room.players.values.map { it.name.lowercase() }.toSet()
        if (finalName.lowercase() in lowerNames) {
            var suffix = 2
            while ("$finalName $suffix".lowercase() in lowerNames) suffix++
            finalName = "$finalName $suffix".take(18)
        }

        val id = "p_" + randomHex(5)
        val newToken = randomHex(16)
        val hasHost = room.players.values.any { it.isHost }
        val player = Player(
            id = id,
            token = newToken,
            name = finalName,
            stamp = assignStamp(room, shape, color),
            isHost = !hasHost,
            connected = true,
            socket = socket
        )

        room.players[id] = player
        room.tokens[newToken] = id
        socket.roomCode = room.code
        socket.playerId = id
        socket.role = "player"
        broadcastRoom(room)
        return null
    }

    private fun attachHostDisplay(room: Room, socket: ClientSocket) {
        room.lastActivity = System.currentTimeMillis()
        room.hostDisplays.add(socket)
        socket.roomCode = room.code
        socket.role = "host_display"
        sendHostDisplay(room, socket, null)
    }

    private fun leavePlayer(room: Room, playerId: String) {
        val p = room.players.remove(playerId) ?: return
        p.socket?.let {
            it.roomCode = null
            it.playerId = null
        }
        room.tokens.remove(p.token)
        if (room.game != null && room.players.size < 2) {
            stopGame(room, "Túl kevés játékos maradt a kör folytatásához.")
            return
        }
        ensureHost(room)
        broadcastRoom(room)
    }

    private fun kickPlayer(room: Room, requesterId: String, targetId: String): String? {
        val req = room.players[requesterId]
        if (req == null || !req.isHost) return "Csak a házigazda távolíthat el játékost."
        if (requesterId == targetId) return "Saját magadat nem dobhatod ki."
        val target = room.players[targetId] ?: return "A játékos nem található."
        target.socket?.let {
            it.send(JSONObject().put("type", "kicked").put("message", "A házigazda eltávolított a szobából."))
            try { it.close("Kicked") } catch (_: Exception) {}
        }
        leavePlayer(room, targetId)
        return null
    }

    private fun ensureHost(room: Room) {
        if (room.players.isEmpty()) return
        if (room.players.values.any { it.isHost && it.connected }) return
        val next = room.players.values.firstOrNull { it.connected } ?: room.players.values.first()
        for (p in room.players.values) p.isHost = (p.id == next.id)
    }

    private fun startGame(room: Room, playerId: String, options: JSONObject): String? {
        val req = room.players[playerId]
        if (req == null || !req.isHost) return "Csak a házigazda indíthatja a játékot."

        val gameId = options.optString("gameId", "").ifBlank { room.selectedGameId }
        val meta = GAME_METAS.find { it.id == gameId } ?: return "Ismeretlen játék."

        val active = room.players.values.filter { it.connected }
        if (active.size < meta.minPlayers) {
            return "A(z) ${meta.title} játékhoz legalább ${meta.minPlayers} aktív játékos kell (jelenleg: ${active.size})."
        }

        // Remove disconnected ghosts before starting
        val ghosts = room.players.values.filter { !it.connected }.toList()
        for (g in ghosts) {
            room.tokens.remove(g.token)
            room.players.remove(g.id)
        }

        room.game?.cleanup()
        room.selectedGameId = gameId
        room.gameId = gameId
        room.gameMeta = meta
        room.lastActivity = System.currentTimeMillis()

        var initialized = false
        val helpers = object : GameHelpers {
            override fun broadcast() {
                if (initialized) broadcastRoom(room)
            }
            override fun addScore(playerId: String, delta: Int) {
                room.players[playerId]?.let { it.score = (it.score + delta).coerceAtLeast(0) }
            }
            override fun getPlayers(): List<PlayerSnapshot> = room.players.values.map {
                PlayerSnapshot(it.id, it.name, it.stamp, it.score, it.isHost, it.connected)
            }
            override fun endGame() {
                stopGame(room, null)
            }
            override fun withLock(block: () -> Unit) {
                synchronized(lock) { block() }
            }
        }

        room.game = when (gameId) {
            "uno-no-mercy" -> UnoGameEngine("no-mercy", helpers)
            "uno-flip" -> UnoGameEngine("flip", helpers)
            "uno-all-wild" -> UnoGameEngine("all-wild", helpers)
            "cover-story" -> CoverStoryGame(content, options, helpers)
            "impostor" -> ImpostorGame(content, options, helpers)
            "most-likely" -> MostLikelyGame(content, options, helpers)
            "drinktionary" -> DrinktionaryGame(content, options, helpers)
            "broken-phone" -> BrokenPhoneGame(content, helpers)
            "quiplash" -> QuiplashGame(content, helpers)
            "heads-up" -> HeadsUpGame(content, helpers)
            "fishbowl" -> FishbowlGame(content, helpers)
            "dial-in" -> DialInGame(content, options, helpers)
            "counterfeit" -> CounterfeitGame(content, helpers)
            "under-pressure" -> UnderPressureGame(content, options, helpers)
            else -> return "Ismeretlen játék."
        }
        initialized = true
        broadcastRoom(room)
        return null
    }

    private fun stopGame(room: Room, notice: String?) {
        room.game?.cleanup()
        room.game = null
        room.gameId = null
        room.gameMeta = null
        room.lastActivity = System.currentTimeMillis()
        broadcastRoom(room, notice)
    }

    private fun serializePlayers(room: Room): JSONArray = JSONArray().apply {
        for (p in room.players.values) {
            put(JSONObject().apply {
                put("id", p.id)
                put("name", p.name)
                put("stamp", p.stamp.toJson())
                put("score", p.score)
                put("isHost", p.isHost)
                put("connected", p.connected)
            })
        }
    }

    private fun broadcastRoom(room: Room, notice: String? = null) {
        val playersArr = serializePlayers(room)
        val gamesArr = gamesListJson()

        for (p in room.players.values) {
            val sock = p.socket ?: continue
            val payload = JSONObject().apply {
                put("type", "state")
                put("roomCode", room.code)
                put("selectedGameId", room.selectedGameId)
                put("shotsMode", room.shotsMode)
                put("gameId", room.gameId ?: JSONObject.NULL)
                put("gameMeta", room.gameMeta?.toJson() ?: JSONObject.NULL)
                put("games", gamesArr)
                put("players", playersArr)
                put("notice", notice ?: JSONObject.NULL)
                put("me", JSONObject().apply {
                    put("id", p.id)
                    put("name", p.name)
                    put("isHost", p.isHost)
                    put("stamp", p.stamp.toJson())
                    put("score", p.score)
                    put("token", p.token)
                })
                put("gameState", room.game?.getPlayerView(p.id) ?: JSONObject.NULL)
            }
            sock.send(payload)
        }

        for (hostWs in room.hostDisplays.toList()) {
            sendHostDisplay(room, hostWs, notice)
        }
    }

    private fun sendHostDisplay(room: Room, socket: ClientSocket, notice: String?) {
        val payload = JSONObject().apply {
            put("type", "host_state")
            put("roomCode", room.code)
            put("selectedGameId", room.selectedGameId)
            put("shotsMode", room.shotsMode)
            put("gameId", room.gameId ?: JSONObject.NULL)
            put("gameMeta", room.gameMeta?.toJson() ?: JSONObject.NULL)
            put("games", gamesListJson())
            put("players", serializePlayers(room))
            put("gameState", room.game?.getHostView() ?: JSONObject.NULL)
            put("notice", notice ?: JSONObject.NULL)
        }
        socket.send(payload)
    }
}
