// Website pages: marks the visitor's system on the downloads page and fills in the newest desktop release.
// Without JavaScript or GitHub's API the buttons keep their static links to /releases/latest/download/<file>.
(() => {
  const repo = 'mahakusaladhamma/chroncile';
  const platforms = document.querySelectorAll('.platform[data-os]');
  if (!platforms.length) return;

  // Which system is this? userAgentData where the browser has it, the user agent string otherwise.
  const ua = navigator.userAgent || '';
  const hint = (navigator.userAgentData?.platform || '').toLowerCase();
  const os = /android|iphone|ipad|ipod/i.test(ua) ? 'mobile'
    : hint.includes('win') || /windows/i.test(ua) ? 'windows'
      : hint.includes('mac') || /macintosh|mac os x/i.test(ua) ? 'mac'
        : hint.includes('linux') || /linux|x11/i.test(ua) ? 'linux' : '';
  for (const card of platforms) {
    if (card.dataset.os !== os) continue;
    card.classList.add('current');
    card.querySelector('.yours').hidden = false;
    card.parentElement.prepend(card);
  }
  if (os === 'mobile') document.getElementById('mobile-note').hidden = false;

  // Chromium can tell Apple Silicon from Intel; show that Mac's file first.
  if (os === 'mac' && navigator.userAgentData?.getHighEntropyValues) {
    navigator.userAgentData.getHighEntropyValues(['architecture']).then(values => {
      const arch = values.architecture === 'arm' ? 'AppleSilicon' : values.architecture === 'x86' ? 'Intel' : '';
      const link = arch && document.querySelector(`[data-file="ChronicleDesk-macOS-${arch}.zip"]`);
      if (link) { link.classList.add('primary'); link.parentElement.prepend(link); }
    }).catch(() => {});
  }

  const size = bytes => bytes >= 1048576 ? Math.round(bytes / 1048576) + ' MB' : Math.max(1, Math.round(bytes / 1024)) + ' KB';
  fetch(`https://api.github.com/repos/${repo}/releases?per_page=20`, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-cache' })
    .then(response => response.ok ? response.json() : null)
    .then(releases => {
      const release = (releases || []).find(item => !item.draft && !item.prerelease && /^desktop-v\d+\.\d+\.\d+$/.test(item.tag_name));
      if (!release) return;
      const version = release.tag_name.replace('desktop-v', '');
      const published = Date.parse(release.published_at);
      const line = document.getElementById('release-line');
      line.textContent = `Version ${version}` + (Number.isFinite(published) ? `, released ${new Date(published).toLocaleDateString(undefined, { dateStyle: 'long' })}` : '') + '. ';
      const notes = document.createElement('a');
      notes.href = release.html_url;
      notes.textContent = 'Release notes and all files';
      line.append(notes);
      const assets = new Map((release.assets || []).map(asset => [asset.name, asset]));
      for (const card of platforms) {
        let missing = 0;
        for (const link of card.querySelectorAll('[data-file]')) {
          const asset = assets.get(link.dataset.file);
          if (!asset) { link.hidden = true; missing++; continue; }
          link.href = asset.browser_download_url;
          link.querySelector('.size').textContent = size(asset.size);
        }
        // A system the newest release does not have yet (0.1.8 was Windows only).
        const pending = card.querySelector('.pending');
        if (pending) pending.hidden = missing === 0 || missing < card.querySelectorAll('[data-file]').length;
      }
    })
    .catch(() => { /* Offline or rate-limited: the static links still point at the latest release. */ });
})();
