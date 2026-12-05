using System.Net;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;

internal static class WifiCertificate
{
    internal static (X509Certificate2 Leaf, byte[] Root) Create(IPAddress ip)
    {
        using var rootKey = RSA.Create(3072);
        using var leafKey = RSA.Create(2048);
        var now = DateTimeOffset.UtcNow;
        var rootRequest = new CertificateRequest("CN=ChronicleDesk Wi-Fi " + ip, rootKey, HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);
        rootRequest.CertificateExtensions.Add(new X509BasicConstraintsExtension(true, true, 0, true));
        rootRequest.CertificateExtensions.Add(new X509KeyUsageExtension(X509KeyUsageFlags.KeyCertSign | X509KeyUsageFlags.CrlSign, true));
        rootRequest.CertificateExtensions.Add(new X509SubjectKeyIdentifierExtension(rootRequest.PublicKey, false));
        using var ca = rootRequest.CreateSelfSigned(now.AddDays(-1), now.AddDays(397));
        var request = new CertificateRequest("CN=" + ip, leafKey, HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);
        var san = new SubjectAlternativeNameBuilder();
        san.AddIpAddress(ip);
        request.CertificateExtensions.Add(san.Build());
        request.CertificateExtensions.Add(new X509BasicConstraintsExtension(false, false, 0, true));
        request.CertificateExtensions.Add(new X509KeyUsageExtension(X509KeyUsageFlags.DigitalSignature | X509KeyUsageFlags.KeyEncipherment, true));
        request.CertificateExtensions.Add(new X509EnhancedKeyUsageExtension(new OidCollection { new("1.3.6.1.5.5.7.3.1") }, false));
        using var signed = request.Create(ca, now.AddMinutes(-5), now.AddDays(395), RandomNumberGenerator.GetBytes(16));
        using var withKey = signed.CopyWithPrivateKey(leafKey);
        var password = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        var pfx = withKey.Export(X509ContentType.Pfx,password);
        try
        {
            // Schannel needs a key tied to a Windows key container, not the ephemeral RSA handle.
            return (X509CertificateLoader.LoadPkcs12(pfx,password,X509KeyStorageFlags.UserKeySet | X509KeyStorageFlags.Exportable), ca.Export(X509ContentType.Cert));
        }
        finally { CryptographicOperations.ZeroMemory(pfx); }
    }

    internal static (X509Certificate2 Leaf, string RootPath) LoadOrCreate(IPAddress ip)
    {
        var dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "ChronicleDesk", "WiFi");
        Directory.CreateDirectory(dir);
        var path = Path.Combine(dir, ip + ".cer");
        var marker = Path.Combine(dir, ip + ".thumbprint");
        using var store = new X509Store(StoreName.My, StoreLocation.CurrentUser);
        store.Open(OpenFlags.ReadWrite);
        if (File.Exists(path) && File.Exists(marker))
        {
            var thumbprint = File.ReadAllText(marker).Trim();
            var matches = store.Certificates.Find(X509FindType.FindByThumbprint, thumbprint, false);
            var usable = matches.Cast<X509Certificate2>().FirstOrDefault(c => c.HasPrivateKey && c.NotAfter > DateTime.Now.AddDays(1));
            if (usable is not null) return (usable, path);
        }
        var (leaf, root) = Create(ip);
        using (leaf)
        {
            var password = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
            var pfx = leaf.Export(X509ContentType.Pfx, password);
            try
            {
                var saved = X509CertificateLoader.LoadPkcs12(pfx, password, X509KeyStorageFlags.UserKeySet | X509KeyStorageFlags.PersistKeySet);
                try
                {
                    store.Add(saved);
                    File.WriteAllBytes(path, root);
                    File.WriteAllText(marker, saved.Thumbprint);
                    return (saved, path);
                }
                catch { saved.Dispose(); throw; }
            }
            finally { CryptographicOperations.ZeroMemory(pfx); }
        }
    }
}
