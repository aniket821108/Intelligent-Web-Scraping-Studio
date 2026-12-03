import http from 'http';

export interface MockServerInstance {
  server: http.Server;
  port: number;
  origin: string;
  close: () => Promise<void>;
}

const CATALOGUE_ITEMS = [
  {
    slug: 'solaris-drift',
    title: 'Solaris Drift',
    originalTitle: 'Solaris Drift',
    contentType: 'movie',
    releaseYear: 2024,
    genres: ['Sci-Fi', 'Drama'],
    language: 'English',
    country: 'Canada',
    rating: 8.7,
    duration: '2h 18m',
    director: ['Elena Vance'],
    cast: ['Marcus Thorne', 'Hana Sato'],
    description:
      'An orbital archivist intercepts encrypted telemetry from a vanished deep-space research station.',
  },
  {
    slug: 'echoes-of-kyoto',
    title: 'Echoes of Kyoto',
    originalTitle: '京都の残響',
    contentType: 'series',
    releaseYear: 2023,
    genres: ['Mystery', 'Thriller'],
    language: 'Japanese',
    country: 'Japan',
    rating: 9.1,
    duration: '52m/ep',
    seasons: 2,
    director: ['Kenji Takahashi'],
    cast: ['Aoi Nakamura', 'Ren Kobayashi'],
    description:
      'A restoration specialist uncovers centuries-old architectural ciphers hidden across Kyoto shrines.',
  },
  {
    slug: 'nebula-guardians',
    title: 'Nebula Guardians',
    originalTitle: 'Nebula Guardians',
    contentType: 'animation',
    releaseYear: 2025,
    genres: ['Animation', 'Adventure', 'Fantasy'],
    language: 'English',
    country: 'USA',
    rating: 8.4,
    duration: '1h 42m',
    director: ['Sofia Morales'],
    cast: ['Liam Brooks', 'Zara Chen'],
    description:
      'Young star-cartographers chart the luminous reefs of a fractured nebula.',
  },
  {
    slug: 'the-silent-cartographer',
    title: 'The Silent Cartographer',
    originalTitle: 'Le Cartographe Silencieux',
    contentType: 'documentary',
    releaseYear: 2022,
    genres: ['Documentary', 'History'],
    language: 'French',
    country: 'France',
    rating: 7.9,
    duration: '1h 28m',
    director: ['Claire Laurent'],
    cast: ['Claire Laurent'],
    description:
      'A historical portrait of hand-engraved maritime atlases from the 18th century.',
  },
];

function renderDetailHtml(origin: string, item: (typeof CATALOGUE_ITEMS)[number]) {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': item.contentType === 'series' ? 'TVSeries' : 'Movie',
    name: item.title,
    datePublished: `${item.releaseYear}-01-01`,
    genre: item.genres,
    description: item.description,
  };

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${item.title} (${item.releaseYear}) — Mock Catalogue</title>
  <meta name="description" content="${item.description}" />
  <meta property="og:title" content="${item.title}" />
  <meta property="og:description" content="${item.description}" />
  <meta property="og:image" content="${origin}/posters/${item.slug}.jpg" />
  <script type="application/ld+json">${JSON.stringify(jsonLd)}</script>
</head>
<body>
  <main class="detail-page" data-catalogue-item="true" data-slug="${item.slug}">
    <div class="poster"><img class="poster" src="${origin}/posters/${item.slug}.jpg" alt="${item.title} Poster" /></div>
    <h1 class="movie-title" data-field="title">${item.title}</h1>
    <p class="original-title" data-field="originalTitle">${item.originalTitle}</p>
    <span class="content-type" data-field="contentType">${item.contentType}</span>
    <span class="release-year" data-field="releaseYear">${item.releaseYear}</span>
    <span class="language" data-field="language">${item.language}</span>
    <span class="country" data-field="country">${item.country}</span>
    <span class="rating-score" data-field="rating">${item.rating}</span>
    <span class="duration" data-field="duration">${item.duration}</span>
    ${item.seasons ? `<span class="seasons-count" data-field="seasons">${item.seasons}</span>` : ''}
    <ul class="genres">${item.genres.map((g) => `<li class="genre-tag" data-field="genres">${g}</li>`).join('')}</ul>
    <ul class="director-list">${item.director.map((d) => `<li data-field="director">${d}</li>`).join('')}</ul>
    <ul class="cast-list">${item.cast.map((c) => `<li data-field="cast">${c}</li>`).join('')}</ul>
    <p class="synopsis" data-field="description">${item.description}</p>
    <!-- Harmless synthetic stream reference to verify our validator strips restricted media URLs -->
    <a class="forbidden-stream" href="${origin}/stream/master.m3u8" style="display:none">Stream</a>
  </main>
</body>
</html>`;
}

export async function startMockCatalogueServer(preferredPort = 0): Promise<MockServerInstance> {
  const server = http.createServer((req, res) => {
    const address = server.address() as { port: number } | null;
    const origin = `http://127.0.0.1:${address?.port ?? preferredPort}`;
    const reqPath = (req.url || '/').split('?')[0];

    if (reqPath === '/robots.txt') {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('User-agent: *\nAllow: /\nDisallow: /private-admin/\nCrawl-delay: 1\n');
      return;
    }

    if (reqPath === '/private-admin/secret') {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<html><title>Admin Restricted</title><body>Disallowed path</body></html>');
      return;
    }

    if (reqPath === '/challenge-demo') {
      res.writeHead(403, { 'Content-Type': 'text/html', 'cf-mitigated': 'challenge' });
      res.end('<html><title>Just a moment...</title><div class="cf-turnstile">Verify</div></html>');
      return;
    }

    if (reqPath.startsWith('/posters/') && reqPath.endsWith('.jpg')) {
      res.writeHead(200, { 'Content-Type': 'image/jpeg' });
      res.end(Buffer.from('FFD8FFE000104A46494600010101004800480000FFD9', 'hex'));
      return;
    }

    if (reqPath === '/spa-catalogue') {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(`<!doctype html>
<html>
<head><title>SPA Catalogue — Mock</title></head>
<body>
  <div id="root"></div>
  <script>
    const items = ${JSON.stringify(CATALOGUE_ITEMS.slice(0, 2))};
    document.getElementById('root').innerHTML = '<div class="catalogue-grid">' + items.map(item =>
      '<article class="movie-card" data-catalogue-item="true">' +
      '<h2 class="movie-title">' + item.title + '</h2>' +
      '<span class="content-type">' + item.contentType + '</span>' +
      '<span class="release-year">' + item.releaseYear + '</span>' +
      '<span class="rating-score">' + item.rating + '</span>' +
      '<p class="synopsis">' + item.description + '</p>' +
      '<a href="/movie/' + item.slug + '">Details</a>' +
      '</article>'
    ).join('') + '</div>';
  </script>
</body>
</html>`);
      return;
    }

    if (reqPath === '/unstructured-movie') {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(`<!doctype html>
<html>
<head><title>Unstructured Note</title></head>
<body>
  <article>
    <p>Midnight Telemetry was released in 2024 as a gripping Sci-Fi thriller film in English, rating 8.2/10.</p>
  </article>
</body>
</html>`);
      return;
    }

    if (reqPath.startsWith('/movie/')) {
      const slug = reqPath.replace('/movie/', '');
      const item = CATALOGUE_ITEMS.find((c) => c.slug === slug);
      if (item) {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end(renderDetailHtml(origin, item));
        return;
      }
    }

    if (reqPath === '/' || reqPath === '/catalogue' || reqPath === '/catalogue/page/2') {
      const cardsHtml = CATALOGUE_ITEMS.map(
        (item) => `
        <article class="movie-card" data-catalogue-item="true" data-type="${item.contentType}">
          <div class="poster"><img src="${origin}/posters/${item.slug}.jpg" alt="${item.title}" /></div>
          <h2 class="movie-title">${item.title}</h2>
          <span class="content-type">${item.contentType}</span>
          <span class="release-year">${item.releaseYear}</span>
          <span class="language">${item.language}</span>
          <span class="rating-score">${item.rating}</span>
          <div class="genres">${item.genres.map((g) => `<span class="genre-tag">${g}</span>`).join('')}</div>
          <p class="synopsis">${item.description}</p>
          <a href="${origin}/movie/${item.slug}">View Details</a>
        </article>`,
      ).join('\n');

      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Mock Movie &amp; Series Catalogue</title>
  <meta name="description" content="Authorized local mock catalogue for end-to-end scraper testing." />
  <meta property="og:title" content="Mock Movie Catalogue" />
</head>
<body>
  <header>
    <h1>Mock Movie &amp; TV Series Catalogue</h1>
  </header>
  <main>
    <section class="catalogue-grid">${cardsHtml}</section>
    <table>
      <thead><tr><th>Title</th><th>Type</th><th>Year</th></tr></thead>
      <tbody>
        ${CATALOGUE_ITEMS.map((i) => `<tr><td>${i.title}</td><td>${i.contentType}</td><td>${i.releaseYear}</td></tr>`).join('')}
      </tbody>
    </table>
    <nav class="pagination" aria-label="Pagination">
      <a href="${origin}/catalogue">1</a>
      <a rel="next" href="${origin}/catalogue/page/2">2</a>
    </nav>
  </main>
</body>
</html>`);
      return;
    }

    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not found');
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(preferredPort, '127.0.0.1', () => {
      server.removeListener('error', reject);
      resolve();
    });
  });
  const actualPort = (server.address() as { port: number }).port;
  return {
    server,
    port: actualPort,
    origin: `http://127.0.0.1:${actualPort}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
