package hu.haziszabaly.app.server

import android.content.Context
import hu.haziszabaly.app.net.LanUtils
import hu.haziszabaly.app.net.QrSvg
import io.ktor.http.*
import io.ktor.server.application.*
import io.ktor.server.cio.*
import io.ktor.server.engine.*
import io.ktor.server.response.*
import io.ktor.server.routing.*
import io.ktor.server.websocket.*
import io.ktor.websocket.*
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.net.URLEncoder
import java.time.Duration

class EmbeddedServer(
    private val appContext: Context,
    val port: Int = 3000
) {
    private val content = ContentLoader.load(appContext)
    private val roomManager = RoomManager(content)
    private var engine: ApplicationEngine? = null

    val isRunning: Boolean
        get() = engine != null

    fun start() {
        if (engine != null) return
        val server = embeddedServer(CIO, port = port, host = "0.0.0.0") {
            install(WebSockets) {
                pingPeriod = Duration.ofSeconds(20)
                timeout = Duration.ofSeconds(30)
                maxFrameSize = 2L * 1024L * 1024L
                masking = false
            }

            routing {
                get("/api/info") {
                    val addrs = LanUtils.getLanAddresses()
                    val primaryIp = addrs.firstOrNull()?.address ?: "127.0.0.1"
                    val baseUrl = "http://$primaryIp:$port"
                    val addrArr = JSONArray()
                    for (a in addrs) {
                        addrArr.put(JSONObject().apply {
                            put("name", a.name)
                            put("address", a.address)
                            put("isWifi", a.isWifi)
                            put("url", "http://${a.address}:$port")
                        })
                    }
                    val resp = JSONObject().apply {
                        put("port", port)
                        put("primaryIp", primaryIp)
                        put("baseUrl", baseUrl)
                        put("addresses", addrArr)
                        put("games", roomManager.gamesListJson())
                        put("stamps", roomManager.stampsJson())
                        put("openRooms", roomManager.listOpenRoomsJson())
                    }
                    call.response.header(HttpHeaders.CacheControl, "no-store")
                    call.respondText(resp.toString(), ContentType.Application.Json)
                }

                get("/api/qr") {
                    val roomCode = (call.request.queryParameters["room"] ?: "").trim().uppercase()
                    val hostHeader = call.request.headers[HttpHeaders.Host]
                    val baseUrl = if (!hostHeader.isNullOrBlank() &&
                        !hostHeader.startsWith("localhost") &&
                        !hostHeader.startsWith("127.0.0.1")
                    ) {
                        "http://$hostHeader"
                    } else {
                        "http://${LanUtils.getPrimaryLanIp()}:$port"
                    }
                    val target = if (roomCode.isNotEmpty()) {
                        "$baseUrl/?room=${URLEncoder.encode(roomCode, "UTF-8")}"
                    } else {
                        baseUrl
                    }
                    val svg = QrSvg.generate(target)
                    call.response.header(HttpHeaders.CacheControl, "no-store")
                    call.respondText(svg, ContentType.Image.SVG)
                }

                webSocket("/ws") {
                    val outbox = Channel<String>(Channel.UNLIMITED)
                    val sendJob = launch {
                        try {
                            for (text in outbox) {
                                send(Frame.Text(text))
                            }
                        } catch (_: Exception) {
                        }
                    }

                    val clientSocket = ClientSocket(
                        sender = { text -> outbox.trySend(text) },
                        closer = { reason ->
                            launch {
                                try {
                                    close(CloseReason(CloseReason.Codes.NORMAL, reason))
                                } catch (_: Exception) {}
                            }
                        }
                    )

                    try {
                        for (frame in incoming) {
                            if (frame is Frame.Text) {
                                roomManager.handleMessage(clientSocket, frame.readText())
                            }
                        }
                    } catch (_: Exception) {
                    } finally {
                        roomManager.handleDisconnect(clientSocket)
                        outbox.close()
                        sendJob.cancel()
                    }
                }

                // Serve bundled static frontend assets from assets/public/
                get("{...}") {
                    val rawPath = call.request.local.uri.substringBefore('?')
                    val mapped = when (rawPath) {
                        "", "/" -> "index.html"
                        "/host", "/tv" -> "host.html"
                        else -> rawPath.removePrefix("/")
                    }
                    if (mapped.contains("..")) {
                        call.respond(HttpStatusCode.Forbidden, "Tiltott útvonal")
                        return@get
                    }
                    try {
                        val bytes = appContext.assets.open("public/$mapped").use { it.readBytes() }
                        val ct = contentTypeFor(mapped)
                        call.response.header(HttpHeaders.CacheControl, "no-store, no-cache, must-revalidate")
                        call.respondBytes(bytes, ct)
                    } catch (_: Exception) {
                        call.respond(HttpStatusCode.NotFound, "Az oldal nem található.")
                    }
                }
            }
        }
        server.start(wait = false)
        engine = server
    }

    fun stop() {
        roomManager.shutdown()
        try {
            engine?.stop(300, 800)
        } catch (_: Exception) {
        }
        engine = null
    }

    private fun contentTypeFor(path: String): ContentType = when {
        path.endsWith(".html") -> ContentType.Text.Html.withCharset(Charsets.UTF_8)
        path.endsWith(".css") -> ContentType.Text.CSS.withCharset(Charsets.UTF_8)
        path.endsWith(".js") -> ContentType.Application.JavaScript.withCharset(Charsets.UTF_8)
        path.endsWith(".json") -> ContentType.Application.Json.withCharset(Charsets.UTF_8)
        path.endsWith(".webmanifest") -> ContentType.parse("application/manifest+json; charset=utf-8")
        path.endsWith(".svg") -> ContentType.Image.SVG
        path.endsWith(".png") -> ContentType.Image.PNG
        else -> ContentType.Application.OctetStream
    }
}
