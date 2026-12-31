package hu.haziszabaly.app.net

import android.content.Context
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.os.Build

data class DiscoveredHost(
    val serviceName: String,
    val host: String,
    val port: Int
) {
    val url: String get() = "http://$host:$port"
}

class NsdHelper(context: Context) {

    companion object {
        private const val SERVICE_TYPE = "_haziszabaly._tcp."
    }

    private val nsdManager = context.getSystemService(Context.NSD_SERVICE) as? NsdManager
    private var regListener: NsdManager.RegistrationListener? = null
    private var discListener: NsdManager.DiscoveryListener? = null
    private val found = LinkedHashMap<String, DiscoveredHost>()

    fun registerHostService(port: Int) {
        val mgr = nsdManager ?: return
        unregisterHostService()
        val info = NsdServiceInfo().apply {
            serviceName = "Haziszabaly-${Build.MODEL.take(12)}"
            serviceType = SERVICE_TYPE
            setPort(port)
        }
        val listener = object : NsdManager.RegistrationListener {
            override fun onServiceRegistered(serviceInfo: NsdServiceInfo) {}
            override fun onRegistrationFailed(serviceInfo: NsdServiceInfo, errorCode: Int) {}
            override fun onServiceUnregistered(serviceInfo: NsdServiceInfo) {}
            override fun onUnregistrationFailed(serviceInfo: NsdServiceInfo, errorCode: Int) {}
        }
        regListener = listener
        try {
            mgr.registerService(info, NsdManager.PROTOCOL_DNS_SD, listener)
        } catch (_: Exception) {
        }
    }

    fun unregisterHostService() {
        val mgr = nsdManager ?: return
        regListener?.let {
            try {
                mgr.unregisterService(it)
            } catch (_: Exception) {
            }
        }
        regListener = null
    }

    @Suppress("DEPRECATION")
    fun startDiscovery(onUpdated: (List<DiscoveredHost>) -> Unit) {
        val mgr = nsdManager ?: return
        stopDiscovery()
        synchronized(found) { found.clear() }

        val listener = object : NsdManager.DiscoveryListener {
            override fun onDiscoveryStarted(regType: String) {}
            override fun onServiceFound(service: NsdServiceInfo) {
                if (!service.serviceType.contains("haziszabaly")) return
                try {
                    mgr.resolveService(service, object : NsdManager.ResolveListener {
                        override fun onResolveFailed(serviceInfo: NsdServiceInfo, errorCode: Int) {}
                        override fun onServiceResolved(serviceInfo: NsdServiceInfo) {
                            val host = serviceInfo.host?.hostAddress ?: return
                            val port = serviceInfo.port
                            val item = DiscoveredHost(serviceInfo.serviceName, host, port)
                            val snapshot = synchronized(found) {
                                found[item.url] = item
                                found.values.toList()
                            }
                            onUpdated(snapshot)
                        }
                    })
                } catch (_: Exception) {
                }
            }

            override fun onServiceLost(service: NsdServiceInfo) {
                val snapshot = synchronized(found) {
                    found.entries.removeAll { it.value.serviceName == service.serviceName }
                    found.values.toList()
                }
                onUpdated(snapshot)
            }

            override fun onDiscoveryStopped(serviceType: String) {}
            override fun onStartDiscoveryFailed(serviceType: String, errorCode: Int) {}
            override fun onStopDiscoveryFailed(serviceType: String, errorCode: Int) {}
        }
        discListener = listener
        try {
            mgr.discoverServices(SERVICE_TYPE, NsdManager.PROTOCOL_DNS_SD, listener)
        } catch (_: Exception) {
        }
    }

    fun stopDiscovery() {
        val mgr = nsdManager ?: return
        discListener?.let {
            try {
                mgr.stopServiceDiscovery(it)
            } catch (_: Exception) {
            }
        }
        discListener = null
    }
}
