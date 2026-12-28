"""Run with Python 3 after both the release build and the isolated fixture build."""
from html.parser import HTMLParser
from pathlib import Path
import json
import xml.etree.ElementTree as xml
from urllib.parse import urlsplit

class Document(HTMLParser):
    def __init__(self, file):
        super().__init__()
        self.links, self.ids, self.schemas = [], set(), []
        self.schema = self.canonical = False
        self.feed(file.read_text(encoding='utf8'))

    def handle_starttag(self, tag, pairs):
        a = dict(pairs)
        if 'id' in a:
            self.ids.add(a['id'])
        if a.get('rel') == 'canonical':
            self.canonical = a['href']
        if tag == 'script' and a.get('type') == 'application/ld+json':
            self.schema = True
        for k in ('src', 'href'):
            if a.get(k):
                self.links.append(a[k])

    def handle_endtag(self, tag):
        if tag == 'script':
            self.schema = False

    def handle_data(self, data):
        if self.schema:
            self.schemas.append(json.loads(data))

for root, prefix in [(Path('dist'), '/'), (Path('artifacts/fixture'), '/harshith.online/')]:
    pages = {f: Document(f) for f in root.rglob('*.html')}
    assert pages
    assert not any((root / d).exists() for d in ("tools","resources","learn","news"))
    assert not (root / "posts.xml").exists()
    total = 0
    for file, doc in pages.items():
        if file.parent.name != 'offline':
            assert doc.canonical and urlsplit(doc.canonical).path.startswith(prefix), file
            assert any(s['@type'] == 'WebSite' for s in doc.schemas)
        for schema in doc.schemas:
            if schema['@type'] == 'JobPosting':
                assert root != Path('dist') or file.parent.parent.name == 'jobs'
                assert schema['validThrough'] and schema['datePosted']
        for link in doc.links:
            u = urlsplit(link)
            if u.scheme:
                assert u.scheme in ('https', 'http'), link
                continue
            assert not u.path or u.path.startswith(prefix), (file, link)
            target = (root / u.path[len(prefix):]) if u.path else file
            if target.is_dir():
                target /= 'index.html'
            assert target.is_file(), (file, target)
            if u.fragment:
                assert u.fragment in pages[target].ids, (file, target, u.fragment)
            total += 1
    for name in ('sitemap','jobs','rss'):
        xml.parse(root / (name+'.xml'))
    assert 'sitemap.xml' in (root/'robots.txt').read_text()
    manifest = json.loads((root/'manifest.webmanifest').read_text())
    assert all((root / icon['src']).exists() for icon in manifest['icons'])
    print(root, len(pages), 'pages', total, 'local links, assets and anchors verified')
