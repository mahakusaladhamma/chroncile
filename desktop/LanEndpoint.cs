using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;

internal sealed record LanEndpoint(string Name, IPAddress Address, int PrefixLength)
{
    internal string Url(int port) => $"http://{Address}:{port}/";

    internal bool Accepts(IPAddress? remote)
    {
        if (remote is null || !IsPrivate(remote)) return false;
        var here = Address.GetAddressBytes();
        var there = remote.GetAddressBytes();
        var remaining = PrefixLength;
        for (var i = 0; i < here.Length && remaining > 0; i++, remaining -= 8)
        {
            var mask = (0xff << Math.Max(0, 8 - remaining)) & 0xff;
            if ((here[i] & mask) != (there[i] & mask)) return false;
        }
        return true;
    }

    private static bool IsPrivate(IPAddress address)
    {
        if (address.AddressFamily != AddressFamily.InterNetwork) return false;
        var b = address.GetAddressBytes();
        return b[0] == 10 || (b[0] == 172 && b[1] is >= 16 and <= 31) || (b[0] == 192 && b[1] == 168);
    }

    internal static LanEndpoint[] Available()
    {
        var endpoints = new List<LanEndpoint>();
        foreach (var adapter in NetworkInterface.GetAllNetworkInterfaces())
        {
            if (adapter.OperationalStatus != OperationalStatus.Up ||
                adapter.NetworkInterfaceType is NetworkInterfaceType.Loopback or NetworkInterfaceType.Tunnel) continue;
            try
            {
                foreach (var address in adapter.GetIPProperties().UnicastAddresses)
                    if (IsPrivate(address.Address) && address.PrefixLength is >= 8 and <= 32)
                        endpoints.Add(new(adapter.Name, address.Address, address.PrefixLength));
            }
            catch (NetworkInformationException) { /* The adapter disappeared while being read. */ }
        }
        return endpoints.DistinctBy(endpoint => endpoint.Address).OrderBy(endpoint => endpoint.Name).ToArray();
    }
}
