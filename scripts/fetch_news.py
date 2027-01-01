#!/usr/bin/env python3
"""Берёт свежие заголовки из RSS «Новостей ООН» и складывает их в news.json.

Запускается по расписанию из .github/workflows/news.yml. Только стандартная библиотека.
"""
import datetime, gzip, hashlib, html, json, pathlib, re, sys, urllib.request, zlib
import xml.etree.ElementTree as ET
from email.utils import parsedate_to_datetime

FEED = 'https://news.un.org/feed/subscribe/ru/news/all/rss.xml'
SOURCE = 'Новости ООН'
OUT = pathlib.Path('news.json')
KEEP = 20
DIGESTS = ('Главные новости дня', 'Главные события')  # обзоры повторяют отдельные новости


def clean(text):
    text = re.sub(r'<[^>]+>', ' ', html.unescape(text or ''))
    return re.sub(r'\s+', ' ', html.unescape(text)).strip()


def short(text, limit=240):
    if len(text) <= limit:
        return text
    cut = text[:limit]
    end = max(cut.rfind('. '), cut.rfind('! '), cut.rfind('? '))
    return cut[:end + 1] if end > 80 else cut[:cut.rfind(' ')].rstrip(',;:–— ') + '…'


def unpack(data):
    """Некоторые серверы сжимают ответ, даже если их об этом не просили."""
    if data[:2] == b'\x1f\x8b':
        data = gzip.decompress(data)
    elif data[:1] == b'\x78':
        data = zlib.decompress(data)
    return data.strip()


def parse(data):
    for item in ET.fromstring(data).iter('item'):
        title = clean(item.findtext('title'))
        link = (item.findtext('link') or '').strip().replace('http://', 'https://', 1)
        if not title or title.startswith(DIGESTS) or not link.startswith('https://news.un.org/'):
            continue
        try:
            date = parsedate_to_datetime(item.findtext('pubDate')).date().isoformat()
        except (TypeError, ValueError):
            continue
        yield {'id': 'un' + hashlib.sha1(link.encode()).hexdigest()[:10], 'date': date, 'title': title,
               'text': short(clean(item.findtext('description'))), 'url': link, 'source': SOURCE}


def load():
    try:
        return json.loads(OUT.read_text(encoding='utf-8'))
    except (OSError, ValueError):
        return {'items': []}


def save(items, error=''):
    data = {'updated': datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='minutes'), 'items': items}
    if error:
        data['error'] = error
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')


def main():
    old = load()
    seen = ''
    try:
        request = urllib.request.Request(FEED, headers={
            'User-Agent': 'krugozor-news (+https://github.com/hvx-hue/krugozor)',
            'Accept': 'application/rss+xml, application/xml;q=0.9'})
        with urllib.request.urlopen(request, timeout=30) as response:
            raw = response.read()
            seen = f"{response.status} {response.headers.get('Content-Type')} {response.headers.get('Content-Encoding')} {raw[:80]!r}"
        fresh = list(parse(unpack(raw)))
        if not fresh:
            raise ValueError('в ленте нет подходящих записей')
    except Exception as error:  # сеть или формат: старые новости остаются
        print('Не удалось получить ленту:', error, file=sys.stderr)
        if not old.get('items'):
            save([], f'{type(error).__name__}: {error} {seen}'.strip())
        return
    merged = {i['id']: i for i in old.get('items', []) + fresh if not i['title'].startswith(DIGESTS)}
    items = sorted(merged.values(), key=lambda i: (i['date'], i['id']), reverse=True)[:KEEP]
    if items != old.get('items') or old.get('error'):
        save(items)
        print('Записано новостей:', len(items))
    else:
        print('Нового нет')


if __name__ == '__main__':
    main()
