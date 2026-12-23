import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ComposableMap, Geographies, Geography, Line, Marker, ZoomableGroup } from 'react-simple-maps';
import worldMap from 'world-atlas/land-110m.json';
import SupabaseSync from './sync/SupabaseSync.jsx';
import { shouldNavigateToTripFromClick, updateDestination } from './mobileInteractions.js';
import { summarizeNotebook } from './profile.js';
import { readNotebookForUser, removeLegacyPhotoData, writeNotebookForUser } from './sync/notebook.js';
import './styles.css';

const STATUSES = [['dreaming', 'Dreaming'], ['planning', 'Planning'], ['booked', 'Booked'], ['been', 'Been there']];
const STATUS_LABELS = Object.fromEntries(STATUSES);
const MOODS = [['sea', 'Sea and beach'], ['hike', 'Hiking'], ['road', 'Road trip'], ['culture', 'Culture'], ['food', 'Food']];
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const MONTH_LETTERS = 'JFMAMJJASOND'.split('');
const TIER_LABELS = { L: 'Cheap/Shoulder season', M: 'Middle/Mixed', P: 'Expensive/Peak season' };
const WEATHER_LABELS = { G: 'Sun: drier / warmer', O: 'Rain: wetter / humid', R: 'Rain/storm: wetter', S: 'Snow: colder / wintry' };
const WEATHER_GLYPHS = { G: '☀', O: '☔', R: '☔', S: '❄' };
const CORE_STARTER = [
  {
    id: 'tci', name: 'Turks and Caicos', region: 'British Overseas Territory', type: 'place',
    lat: 21.8, lon: -71.9, status: 'dreaming', tags: [],
    spots: [], days: [],
    tiers: 'PPPPMLLLLLMP', wx: 'GGGGOORRRROG', when: '', note: '',
    route: []
  },
  {
    id: 'moorea', name: 'Moorea', region: 'French Polynesia', type: 'place',
    lat: -17.53, lon: -149.83, status: 'dreaming', tags: [],
    spots: [], days: [],
    tiers: 'LLLLMMPPPMML', wx: 'RRROGGGGGGOR', when: '', note: '', route: []
  },
  {
    id: 'hawaii', name: 'Hawaiʻi (Big Island)', region: 'Hawaii, USA', type: 'place',
    lat: 19.6, lon: -155.5, status: 'dreaming', tags: [],
    spots: [], days: [],
    tiers: 'MLPMLPPPLLLP', wx: 'OOOOGGGGGGOO', when: '', note: '', route: []
  },
  {
    id: 'channel', name: 'Channel Islands', region: 'California, USA', type: 'place',
    lat: 34, lon: -119.75, status: 'dreaming', tags: [],
    spots: [], days: [],
    tiers: 'LLMMMPPPLLLL', wx: 'RRGGGOOOGGOR', when: '', note: '', route: []
  },
  {
    id: 'pch', name: 'Pacific Coast Highway', region: 'California, USA', type: 'road',
    lat: 36.37, lon: -121.9, status: 'dreaming', tags: [],
    route: [], routeNames: [], spots: [], days: [],
    tiers: 'LLMMMPPPLLLL', wx: 'RRGGGOOOGGOR', when: '', note: ''
  }
];

const blankDestination = (id, name, region, lat, lon) => ({
  id, name, region, type: 'place', lat, lon, status: 'dreaming', tags: [], spots: [], days: [],
  tiers: '', wx: '', when: '', note: '', sourceLinks: [], route: []
});

const ADDITIONAL_STARTER = [
  blankDestination('bali', 'Bali', 'Indonesia', -8.34, 115.09),
  blankDestination('palau', 'Palau', 'Micronesia', 7.51, 134.58),
  blankDestination('bora-bora', 'Bora Bora', 'French Polynesia', -16.5, -151.74),
  blankDestination('solomon-islands', 'Solomon Islands', 'Melanesia', -9.43, 159.96),
  blankDestination('italy', 'Italy', 'Europe', 41.87, 12.57),
  blankDestination('new-zealand', 'New Zealand', 'Oceania', -41.29, 174.78),
  blankDestination('torres-del-paine', 'Torres del Paine', 'Patagonia, Chile', -50.94, -73.41),
  blankDestination('australia', 'Australia', 'Oceania', -25.27, 133.78),
  blankDestination('seychelles', 'Seychelles', 'Indian Ocean', -4.68, 55.49),
  blankDestination('tanzania', 'Tanzania', 'East Africa', -6.37, 34.89),
  blankDestination('spain', 'Spain', 'Europe', 40.46, -3.75),
  blankDestination('portugal', 'Portugal', 'Europe', 39.4, -8.22),
  blankDestination('iceland', 'Iceland', 'North Atlantic', 64.96, -19.02),
  blankDestination('ireland', 'Ireland', 'Europe', 53.14, -7.69),
  blankDestination('croatia', 'Croatia', 'Europe', 45.1, 15.2),
  blankDestination('white-cliffs-dover', 'White Cliffs of Dover', 'England, UK', 51.13, 1.31),
  blankDestination('greece', 'Greece', 'Europe', 39.07, 21.82),
  blankDestination('switzerland', 'Switzerland', 'Europe', 46.82, 8.23),
  blankDestination('norway', 'Norway', 'Europe', 60.47, 8.47),
  blankDestination('south-india', 'South India', 'India', 12.97, 77.59),
  blankDestination('romania', 'Romania', 'Europe', 45.94, 24.97),
  blankDestination('raja-ampat', 'Raja Ampat', 'Indonesia', -0.23, 130.52),
  blankDestination('sulawesi', 'Sulawesi', 'Indonesia', -1.43, 121.45),
  blankDestination('zanzibar', 'Zanzibar', 'Tanzania', -6.16, 39.2),
  blankDestination('belize', 'Belize', 'Central America', 17.19, -88.5),
  blankDestination('grenada', 'Grenada', 'Caribbean', 12.12, -61.68),
  blankDestination('tahiti', 'Tahiti', 'French Polynesia', -17.65, -149.43)
];

const STARTER = [...CORE_STARTER, ...ADDITIONAL_STARTER];

const SOURCE_GUIDANCE = {
  tci: ['Generally driest and most comfortable from roughly December–April; late summer–fall is hotter, wetter, and within Atlantic hurricane season.', 'https://www.visittci.com/about-turks-and-caicos/weather', 'Island conditions vary; check hurricane-season advisories.'],
  moorea: ['The drier, cooler season is generally May–October; November–April is warmer and wetter.', 'https://meteofrance.pf/climat', 'Regional French Polynesia guidance; Moorea conditions can vary locally.'],
  hawaii: ['Travel is possible year-round. Coastal weather is generally more reliable in summer, while winter brings greater rain and surf exposure on windward slopes.', 'https://www.weather.gov/hfo/climate', 'The Big Island has strong elevation and windward/leeward differences.'],
  channel: ['The park is open year-round; late summer through early fall often offers warmer weather and calmer seas, but fog, wind, and rough seas can occur any time.', 'https://www.nps.gov/chis/planyourvisit/weather.htm', 'Conditions vary day-to-day and island-to-island.'],
  pch: ['Late spring through early fall is usually the most dependable period for a coastal road trip; winter storms can affect roads and beaches.', 'https://www.visitcalifornia.com/road-trips/pacific-coast-highway/', 'The route crosses several microclimates; check Caltrans road conditions before departure.'],
  bali: ['The generally drier season is April–October; November–March is wetter, with heavier rain more likely.', 'https://www.bmkg.go.id/iklim/', 'Official Indonesian climate information is regional; rainfall varies across Bali.'],
  palau: ['Palau is warm and humid year-round; February–April is commonly described as relatively drier, but rain is possible every month.', 'https://pristineparadisepalau.com/plan-your-trip/', 'Marine visibility and sea state do not always match air-weather patterns.'],
  'bora-bora': ['May–October is generally drier and less humid; November–April is warmer and wetter.', 'https://meteofrance.pf/climat', 'Regional French Polynesia guidance; tropical showers can occur year-round.'],
  'solomon-islands': ['The drier months are generally more comfortable; eastern islands receive rain more consistently than Honiara.', 'https://www.visitsolomons.com.sb/about-the-solomon/weather/', 'Cyclones are uncommon but possible during the wetter period.'],
  italy: ['Spring and autumn are broadly favorable for sightseeing; summer is hottest and busiest.', 'https://www.italia.it/en/italy/when-to-go', 'Italy is climatically diverse, so interpret this by region.'],
  'new-zealand': ['December–February is warmest; March–May is a useful shoulder season; winter is colder and suited to snow sports.', 'https://www.newzealand.com/us/feature/new-zealand-weather-and-climate/', 'Weather changes quickly and differs between the North and South Islands.'],
  'torres-del-paine': ['For trekking, October–April is the main season; December–February has the longest, warmest days.', 'https://parquetorresdelpaine.cl/planifica-tu-visita/', 'Strong wind and rapidly changing weather remain possible throughout.'],
  australia: ['There is no single national best season: southern Australia is often most comfortable in spring–autumn, while tropical north is commonly favored May–October.', 'https://www.australia.com/en/facts-and-planning/when-to-go.html', 'Match timing to the specific state, coast, reef, or outback region.'],
  seychelles: ['The islands are warm year-round; April–October is influenced by southeast trade winds and is often drier.', 'https://www.seychelles.com/plan-your-visit/when-to-visit', 'Wind and sea conditions vary by island and month.'],
  tanzania: ['For safari, broadly drier periods are June–October and January–February; long rains commonly occur around March–May.', 'https://www.tanzaniaparks.go.tz/pages/best-time-to-visit', 'Safari, Kilimanjaro, and Zanzibar have different optimal periods.'],
  spain: ['Spring and autumn are generally the most moderate seasons; summer is hot, especially inland and in the south.', 'https://www.spain.info/en/discover-spain/weather/', 'Climate varies greatly among Atlantic, Mediterranean, plateau, and island regions.'],
  portugal: ['Spring and autumn generally provide moderate temperatures; summer is warm and dry, especially in the south.', 'https://www.visitportugal.com/en/content/weather-portugal', 'Madeira, the Azores, the Algarve, and northern Portugal differ.'],
  iceland: ['June–August offers the longest daylight and generally easiest road and hiking access; winter has shorter days and possible storms.', 'https://en.vedur.is/climatology/', 'Road and highland access can be restricted outside summer.'],
  ireland: ['May–September generally offers the mildest conditions and longest daylight, but rain is possible year-round.', 'https://www.met.ie/climate', 'Ireland has frequent local variation due to its maritime climate.'],
  croatia: ['May–June and September are generally favorable for the Adriatic coast; July–August are hottest and busiest.', 'https://croatia.hr/en-gb/travel-info/weather', 'The coast, islands, inland, and mountains differ considerably.'],
  'white-cliffs-dover': ['The cliffs can be visited year-round; late spring through early autumn usually provides longer daylight and milder walking conditions.', 'https://www.nationaltrust.org.uk/visit/kent/white-cliffs-of-dover', 'Wind, rain, fog, and slippery paths are possible in every season.'],
  greece: ['April–June and September–October are generally comfortable for sightseeing; July–August are hottest and peak season.', 'https://visitgreece.gr/before-you-travel/weather/', 'Mainland, islands, and mountains differ; check heat and wildfire conditions.'],
  switzerland: ['June–September is generally best for high-altitude hiking; December–March is the principal winter-sports season.', 'https://www.myswitzerland.com/en/planning/about-switzerland/climate/', 'Weather depends strongly on elevation and canton.'],
  norway: ['June–August generally offers the warmest conditions and best access for hiking; winter suits snow and aurora activities.', 'https://www.visitnorway.com/plan-your-trip/seasons-climate/', 'Western fjords, inland areas, and the north have different conditions.'],
  'south-india': ['Timing depends on the state; November–February is often the most broadly comfortable period, but monsoon patterns differ by coast.', 'https://www.keralatourism.org/faq/best-time-to-visit-kerala', 'There is no single South India season.'],
  romania: ['Late spring through early autumn is generally best for broad touring; winter is the principal season for snow activities.', 'https://www.meteoromania.ro/clima/', 'Romania has continental, Black Sea, and mountain climate zones.'],
  'raja-ampat': ['Raja Ampat is tropical year-round; October–April is commonly considered favorable for many marine activities.', 'https://www.indonesia.travel/gb/en/destinations/maluku-papua/west-papua/raja-ampat', 'Wind, rainfall, and visibility vary by island and season.'],
  sulawesi: ['There is no single island-wide best season; northern, central, and southern Sulawesi have different rainfall patterns.', 'https://www.bmkg.go.id/iklim/', 'Use regional and monthly climate information for the exact route.'],
  zanzibar: ['June–October is generally drier and cooler; January–February is another relatively dry interval.', 'https://www.zanzibartourism.go.tz/', 'Marine conditions and rainfall vary between Unguja and Pemba.'],
  belize: ['The generally drier season is roughly December–May; June–November is wetter and overlaps hurricane season.', 'https://www.travelbelize.org/plan-your-trip/when-to-go/', 'Rainfall varies between the coast, cayes, and inland mountains.'],
  grenada: ['January–May is generally the drier season; June–December is wetter and overlaps Atlantic hurricane season.', 'https://www.puregrenada.com/plan-your-trip/when-to-go/', 'Rainfall varies locally; check hurricane forecasts.'],
  tahiti: ['May–October is generally cooler and drier; November–April is warmer and wetter.', 'https://meteofrance.pf/climat', 'Tahiti’s west and east coasts can have different rainfall and wind.']
};

const SEASON_PROFILES = {
  tci: ['LLLLMMPPPPMM', 'GGGGOORRRROG', 'Drier', 'Shoulder', 'Wetter'],
  moorea: ['PPPPMMLLLLMM', 'RRROGGGGGGOR', 'Drier', 'Shoulder', 'Wetter'],
  hawaii: ['MMMLLPPPPMLL', 'OOOOGGGGGGOO', 'Drier/coastal', 'Shoulder', 'Wetter/windier'],
  channel: ['MMLLPPPPMMLL', 'RRGGGOOOGGOR', 'Calmer/drier', 'Shoulder', 'Cooler/wetter'],
  pch: ['MMLLPPPPMMLL', 'RRGGGOOOGGOR', 'More dependable', 'Shoulder', 'Stormier'],
  bali: ['PPMMLLLLMMMP', 'RRRROGGGGGOR', 'Drier', 'Shoulder', 'Wetter'],
  palau: ['MMLLLLMMMPPM', 'OOOGGGGGGOOO', 'Relatively drier', 'Shoulder', 'Wetter possible'],
  'bora-bora': ['PPMMLLLLMMMP', 'RRROGGGGGGOR', 'Drier', 'Shoulder', 'Wetter'],
  'solomon-islands': ['MMLLMMMPPPPMM', 'OOOORRRROOOO', 'Drier', 'Shoulder', 'Wetter'],
  italy: ['MMLLPPPPMMLL', 'GGGGOORRROGG', 'Milder', 'Shoulder', 'Hottest/busiest'],
  'new-zealand': ['LLMMPPPLLLMM', 'GGGGSSSSSSGG', 'Warmer', 'Shoulder', 'Colder/snow'],
  'torres-del-paine': ['MMLLPPPPMMLL', 'RRRRGGGGGGOR', 'Trekking season', 'Shoulder', 'Colder/less access'],
  australia: ['MMLLPPMMMLLM', 'OOOGGGROOOOGG', 'Region-dependent', 'Shoulder', 'Region-dependent'],
  seychelles: ['MMLLMMMPPPPMM', 'OOOOGGGGOORR', 'Trade-wind/drier', 'Transition', 'Wetter/humid'],
  tanzania: ['LLPPMMLLLLMM', 'GGGGOORRRRGG', 'Drier', 'Shoulder', 'Rainier'],
  spain: ['MMLLPPPPMMLL', 'GGGGOORRROGG', 'Milder', 'Shoulder', 'Hotter/busier'],
  portugal: ['MMLLPPPPMMLL', 'GGGGOORRROGG', 'Milder', 'Shoulder', 'Warmer/drier'],
  iceland: ['MMLLPPPPMMLL', 'RRRRSSSSSSRR', 'Winter', 'Shoulder', 'Easiest access'],
  ireland: ['MMLLPPPPMMLL', 'OOOGGGGOOOOGG', 'Milder/longer days', 'Shoulder', 'More unsettled'],
  croatia: ['MMLLPPPPMMLL', 'GGGGOORRROGG', 'Milder', 'Shoulder', 'Hotter/busier'],
  'white-cliffs-dover': ['MMLLPPPPMMLL', 'OOOGGGGOOOOGG', 'Milder/longer days', 'Shoulder', 'Cooler/wetter'],
  greece: ['MMLLPPPPMMLL', 'GGGGOORRROGG', 'Milder', 'Shoulder', 'Hottest/peak'],
  switzerland: ['PPMMLLLLMMMP', 'RRRRSSSSSSRR', 'Hiking', 'Shoulder', 'Winter sports'],
  norway: ['PPMMLLLLMMMP', 'RRRRSSSSSSRR', 'Winter', 'Shoulder', 'Hiking/long days'],
  'south-india': ['LLMMLLPPPPMM', 'GGGGOORRRROG', 'Drier/comfortable', 'Transition', 'Monsoon varies'],
  romania: ['MMLLPPPPMMLL', 'RRRRGGGGOORR', 'Touring', 'Shoulder', 'Winter/snow'],
  'raja-ampat': ['MMLLLLPPPPMM', 'OOOGGGGGGOOO', 'Marine window', 'Shoulder', 'Variable'],
  sulawesi: ['MMLLMMMPPPPMM', 'OOOGGGOORROO', 'Region-dependent', 'Variable', 'Region-dependent'],
  zanzibar: ['LLMMLLPPMMLL', 'GGGGOORRRRGG', 'Drier', 'Shoulder', 'Rainier'],
  belize: ['LLLMMMPPPPPM', 'GGGGOORRRROO', 'Drier', 'Shoulder', 'Wetter/storm risk'],
  grenada: ['LLLMMMPPPPPM', 'GGGGOORRRROO', 'Drier', 'Shoulder', 'Wetter/storm risk'],
  tahiti: ['PPMMLLLLMMMP', 'RRROGGGGGGOR', 'Drier/cooler', 'Shoulder', 'Wetter/warmer']
};

Object.entries(SEASON_PROFILES).forEach(([id, [pricePattern, weatherPattern, dryLabel, shoulderLabel, wetLabel]]) => {
  const destination = [...CORE_STARTER, ...ADDITIONAL_STARTER].find((item) => item.id === id);
  if (destination) destination.seasonProfile = {
    sourced: false,
    monthLevelSupported: false,
    sourceType: 'broad climate guidance',
    pricePattern,
    weatherPattern,
    labels: { L: 'Cheaper / shoulder', M: 'Middle', P: 'Peak' },
    seasonLabels: { D: dryLabel, S: shoulderLabel, W: wetLabel }
  };
});

Object.entries(SOURCE_GUIDANCE).forEach(([id, [summary, url, caveat]]) => {
  const destination = [...CORE_STARTER, ...ADDITIONAL_STARTER].find((item) => item.id === id);
  if (destination) destination.sourceGuidance = { summary, url, caveat };
});

const CLIMATE_SOURCES = {
  tci: ['WeatherSpark climate search', 'https://weatherspark.com/search?q=Turks%20and%20Caicos'],
  moorea: ['Météo-France Polynesia climate', 'https://meteofrance.pf/climat'],
  hawaii: ['NOAA / National Weather Service Honolulu climate', 'https://www.weather.gov/hfo/climate'],
  channel: ['National Park Service weather guidance', 'https://www.nps.gov/chis/planyourvisit/weather.htm'],
  pch: ['WeatherSpark route climate search', 'https://weatherspark.com/search?q=Pacific%20Coast%20Highway'],
  bali: ['WeatherSpark Bali climate search', 'https://weatherspark.com/search?q=Bali%20Indonesia'],
  palau: ['WeatherSpark Palau climate search', 'https://weatherspark.com/search?q=Palau'],
  'bora-bora': ['WeatherSpark Bora Bora climate search', 'https://weatherspark.com/search?q=Bora%20Bora'],
  'solomon-islands': ['WeatherSpark Solomon Islands climate search', 'https://weatherspark.com/search?q=Solomon%20Islands'],
  italy: ['WeatherSpark Italy climate search', 'https://weatherspark.com/search?q=Italy'],
  'new-zealand': ['WeatherSpark New Zealand climate search', 'https://weatherspark.com/search?q=New%20Zealand'],
  'torres-del-paine': ['WeatherSpark Torres del Paine climate search', 'https://weatherspark.com/search?q=Torres%20del%20Paine'],
  australia: ['WeatherSpark Australia climate search', 'https://weatherspark.com/search?q=Australia'],
  seychelles: ['WeatherSpark Seychelles climate search', 'https://weatherspark.com/search?q=Seychelles'],
  tanzania: ['WeatherSpark Tanzania climate search', 'https://weatherspark.com/search?q=Tanzania'],
  spain: ['WeatherSpark Spain climate search', 'https://weatherspark.com/search?q=Spain'],
  portugal: ['Visit Portugal weather guidance', 'https://www.visitportugal.com/en/content/weather-portugal'],
  iceland: ['WeatherSpark Iceland climate search', 'https://weatherspark.com/search?q=Iceland'],
  ireland: ['Met Éireann climate', 'https://www.met.ie/climate'],
  croatia: ['WeatherSpark Croatia climate search', 'https://weatherspark.com/search?q=Croatia'],
  'white-cliffs-dover': ['WeatherSpark Dover climate search', 'https://weatherspark.com/search?q=Dover%20England'],
  greece: ['WeatherSpark Greece climate search', 'https://weatherspark.com/search?q=Greece'],
  switzerland: ['WeatherSpark Switzerland climate search', 'https://weatherspark.com/search?q=Switzerland'],
  norway: ['WeatherSpark Norway climate search', 'https://weatherspark.com/search?q=Norway'],
  'south-india': ['WeatherSpark South India climate search', 'https://weatherspark.com/search?q=South%20India'],
  romania: ['Meteoromania climate', 'https://www.meteoromania.ro/clima/'],
  'raja-ampat': ['WeatherSpark Raja Ampat climate search', 'https://weatherspark.com/search?q=Raja%20Ampat'],
  sulawesi: ['WeatherSpark Sulawesi climate search', 'https://weatherspark.com/search?q=Sulawesi'],
  zanzibar: ['WeatherSpark Zanzibar climate search', 'https://weatherspark.com/search?q=Zanzibar'],
  belize: ['WeatherSpark Belize climate search', 'https://weatherspark.com/search?q=Belize'],
  grenada: ['WeatherSpark Grenada climate search', 'https://weatherspark.com/search?q=Grenada'],
  tahiti: ['WeatherSpark Tahiti climate search', 'https://weatherspark.com/search?q=Tahiti']
};

Object.entries(CLIMATE_SOURCES).forEach(([id, [label, url]]) => {
  const destination = [...CORE_STARTER, ...ADDITIONAL_STARTER].find((item) => item.id === id);
  if (destination?.sourceGuidance) {
    destination.sourceGuidance = {
      ...destination.sourceGuidance,
      version: 2,
      url,
      sourceLabel: label,
      fallbackUrl: `https://www.google.com/search?q=${encodeURIComponent(`${destination.name} climate weather`)}`,
      sourceNote: url.includes('weatherspark.com/search')
        ? 'This is a live climate search page; choose the closest city or region for the destination.'
        : 'This source was selected because it is a stable climate or park-weather reference.'
    };
  }
});

const seasonalDefaults = (destination) => {
  const southern = destination.lat < -8;
  const tropical = Math.abs(destination.lat) < 23.5;
  if (tropical) return {
    tiers: 'LLMMPPLLLMML',
    wx: southern ? 'GGGGOORRRROG' : 'RRGGOOGGGGOR'
  };
  return {
    tiers: southern ? 'LLMMPPLLLMML' : 'LLMMPPLLLMML',
    wx: southern ? 'GGGGOORRRROG' : 'RRGGOOGGGGOR'
  };
};

ADDITIONAL_STARTER.forEach((destination) => {
  const defaults = seasonalDefaults(destination);
  destination.tiers ||= defaults.tiers;
  destination.wx ||= defaults.wx;
});

const clone = (value) => JSON.parse(JSON.stringify(value));
const coords = (lat, lon) => `${Math.abs(lat).toFixed(1)}°${lat >= 0 ? 'N' : 'S'} ${Math.abs(lon).toFixed(1)}°${lon >= 0 ? 'E' : 'W'}`;
const emptySpot = (text) => ({ text, done: false });
const normalized = (item) => {
  const destination = { ...item };
  delete destination.photos;
  return { ...destination, spots: (item.spots || []).map((s) => typeof s === 'string' ? emptySpot(s) : s), days: item.days || [], food: (Array.isArray(item.food) ? item.food : typeof item.food === 'string' && item.food.trim() ? [item.food] : []).map((entry) => typeof entry === 'string' ? emptySpot(entry) : { ...entry, text: entry.text || entry.name || '', done: Boolean(entry.done) }), tiers: item.tiers || '', wx: item.seasonProfile?.weatherPattern || item.wx || '', seasonProfile: item.seasonProfile || null, sourceLinks: item.sourceLinks || [], sourceGuidance: item.sourceGuidance || null };
};
const searchName = (value) => String(value || '').toLowerCase().normalize('NFKD').replace(/[^\w\s]/g, '').replace(/\s+/g, ' ').trim();
const nominatimUrl = (query) => `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=5&q=${encodeURIComponent(query)}`;
const geocodeLabel = (result) => result.display_name || result.name || 'Unnamed place';
const geocodeRegion = (result) => {
  const address = result.address || {};
  return address.state || address.county || address.region || address.country || '';
};
const geocodeType = (result) => ['city', 'town', 'village', 'municipality', 'island', 'country'].includes(result.type) ? 'place' : 'place';
const weatherSource = (lat, lon) => `https://open-meteo.com/en/docs#latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}`;
const haversine = (a, b) => {
  const radius = 3958.8, rad = Math.PI / 180;
  const dLat = (b[0] - a[0]) * rad, dLon = (b[1] - a[1]) * rad;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLon / 2) ** 2;
  return radius * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
};
const routeDistance = (route = []) => route.slice(1).reduce((total, point, index) => total + haversine(route[index], point), 0);
const routeTime = (route = []) => Math.max(0, routeDistance(route) / 48);
const formatDuration = (hours) => `${Math.floor(hours)} hr ${Math.round((hours % 1) * 60)} min`;
const monthsForPattern = (pattern, code) => MONTHS.filter((_, index) => pattern?.[index] === code);
const budgetSummary = (destination) => {
  const pattern = destination.seasonProfile?.pricePattern || destination.tiers;
  const months = monthsForPattern(pattern, 'L');
  if (!months.length) return 'No budget planning estimate yet. Use the climate guidance above and check current fares.';
  return `Budget planning starting point: ${months.join(', ')}. Green is an editorial shoulder-season estimate, not a live fare or verified demand measurement; compare current flights and lodging before booking.`;
};
const loadDestinations = () => {
  try {
    return readNotebookForUser(null, STARTER, normalized).destinations;
  } catch {
    return [];
  }
};

function MapView({ destinations, selectedId, onSelect, addMode = false, route, selectedStop = null, onStopSelect }) {
  const [position, setPosition] = useState({ coordinates: [0, 15], zoom: 1 });
  const routePoints = route || [];
  const focus = routePoints.length ? [routePoints.reduce((sum, p) => sum + p[1], 0) / routePoints.length, routePoints.reduce((sum, p) => sum + p[0], 0) / routePoints.length] : [0, 15];
  const longitudeSpread = routePoints.length > 1 ? Math.max(...routePoints.map((point) => point[1])) - Math.min(...routePoints.map((point) => point[1])) : 20;
  const latitudeSpread = routePoints.length > 1 ? Math.max(...routePoints.map((point) => point[0])) - Math.min(...routePoints.map((point) => point[0])) : 15;
  const longitudeRadians = Math.max(0.08, longitudeSpread * Math.PI / 180);
  const latitudeRadians = Math.max(0.08, latitudeSpread * Math.PI / 180);
  const routeScale = Math.round(Math.min(4200, Math.max(360, 720 / Math.max(longitudeRadians, latitudeRadians * 1.35))));
  const routeHeight = Math.round(Math.min(680, Math.max(440, 420 + latitudeSpread * 10)));
  const mapContent = <><Geographies geography={worldMap}>{({ geographies }) => geographies.map((geo) => <Geography key={geo.rsmKey} geography={geo} className="geography" />)}</Geographies>
      {routePoints.length > 1 && routePoints.slice(1).map((point, index) => <Line key={`route-${index}`} from={[routePoints[index][1], routePoints[index][0]]} to={[point[1], point[0]]} className="route-line" />)}
      {routePoints.map((point, index) => <Marker key={`route-stop-${index}`} coordinates={[point[1], point[0]]} onClick={() => onStopSelect?.(index)}>
        <circle className="route-hit-area" r={24} aria-label={`Select stop ${index + 1}`} />
        <circle className={`route-marker ${selectedStop === index ? 'selected' : ''}`} r={selectedStop === index ? 17 : 15} />
        <text className="route-number" y="6" textAnchor="middle">{index + 1}</text>
      </Marker>)}
      {!routePoints.length && destinations.map((d) => <Marker key={d.id} coordinates={[d.lon, d.lat]} onClick={() => onSelect(d.id)}><circle className={`destination-marker ${d.id === selectedId ? 'selected' : ''}`} style={{ '--marker-color': `var(--${d.status})` }} r={d.id === selectedId ? 7 : 5} /><title>{d.name} · {d.region} · {STATUS_LABELS[d.status] || 'Unknown status'}</title>{d.id === selectedId && <text className="destination-label" x={d.lon > 20 ? -10 : 10} y="5" textAnchor={d.lon > 20 ? 'end' : 'start'}>{d.name}</text>}</Marker>)}</>;
  return <div className={`map-shell ${addMode ? 'map-add-mode' : ''} ${routePoints.length ? 'route-map-static' : ''}`} style={routePoints.length ? { '--route-height': `${routeHeight}px` } : undefined}><ComposableMap projection="geoMercator" projectionConfig={routePoints.length ? { scale: routeScale, center: focus } : { scale: 145 }} width={1000} height={routePoints.length ? routeHeight : 440}>
    {routePoints.length ? mapContent : <ZoomableGroup center={position.coordinates} zoom={position.zoom} onMoveEnd={setPosition} minZoom={1} maxZoom={8}>
      {mapContent}
    </ZoomableGroup>}
  </ComposableMap>{!routePoints.length && <p className="map-help">Drag to pan. Scroll or pinch to zoom. Markers stay compact to keep the world map readable; select a place from the index or click a marker for its label.</p>}</div>;
}

function App() {
  const [destinations, setDestinations] = useState(loadDestinations);
  const destinationsRef = useRef(destinations);
  const notebookOwner = useRef(null);
  const notebookSnapshot = useRef(null);
  destinationsRef.current = destinations;
  const [cloudReady, setCloudReady] = useState(false);
  const [accountState, setAccountState] = useState(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const profileTriggerRef = useRef(null);
  const profileCloseRef = useRef(null);
  const [mobileSection, setMobileSection] = useState('map');
  const [selectedId, setSelectedId] = useState(() => destinations[0]?.id || null);
  const [statusFilter, setStatusFilter] = useState('all');
  const [moodFilter, setMoodFilter] = useState('all');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [addForm, setAddForm] = useState({ name: '', region: '', type: 'place', lat: '', lon: '', suggestionId: '' });
  const [suggestionIndex, setSuggestionIndex] = useState(-1);
  const [geocodeResults, setGeocodeResults] = useState([]);
  const [geocodeLoading, setGeocodeLoading] = useState(false);
  const [geocodeError, setGeocodeError] = useState('');
  const [selectedGeocode, setSelectedGeocode] = useState(null);
  const [coordinateErrors, setCoordinateErrors] = useState({});
  const geocodeAbort = useRef(null);
  const [theme, setTheme] = useState(() => localStorage.getItem('off-the-postcard-theme') || 'light');
  const selected = destinations.find((d) => d.id === selectedId);
  const tripStats = useMemo(() => summarizeNotebook(destinations), [destinations]);

  useEffect(() => {
    const snapshot = JSON.stringify(destinations);
    if (notebookOwner.current && snapshot === notebookSnapshot.current) return;
    writeNotebookForUser(notebookOwner.current, destinations);
    notebookSnapshot.current = snapshot;
  }, [destinations]);
  useEffect(() => {
    removeLegacyPhotoData().catch((error) => console.error('Could not remove legacy local photo data.', error));
  }, []);
  useEffect(() => { document.documentElement.dataset.theme = theme; localStorage.setItem('off-the-postcard-theme', theme); }, [theme]);
  useEffect(() => {
    if (!profileOpen) return undefined;
    profileCloseRef.current?.focus();
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setProfileOpen(false);
      } else if (event.key === 'Tab') {
        const focusable = Array.from(document.querySelectorAll('.profile-dialog button:not(:disabled)'));
        if (!focusable.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      profileTriggerRef.current?.focus();
    };
  }, [profileOpen]);
  const openProfile = (event) => {
    profileTriggerRef.current = event.currentTarget;
    setProfileOpen(true);
  };
  const selectNotebookOwner = (userId) => {
    const selectedNotebook = readNotebookForUser(userId, STARTER, normalized);
    notebookOwner.current = userId;
    notebookSnapshot.current = JSON.stringify(selectedNotebook.destinations);
    destinationsRef.current = selectedNotebook.destinations;
    setDestinations(selectedNotebook.destinations);
    setSelectedId(selectedNotebook.destinations[0]?.id || null);
    return selectedNotebook;
  };
  const applyCloudDestinations = (items, userId) => {
    if (notebookOwner.current !== userId) return;
    destinationsRef.current = items;
    writeNotebookForUser(userId, items);
    notebookSnapshot.current = JSON.stringify(items);
    setDestinations(items);
    setSelectedId((id) => items.some((item) => item.id === id) ? id : items[0]?.id || null);
  };
  useEffect(() => {
    const query = addForm.name.trim();
    if (!addOpen || query.length < 3 || addForm.suggestionId) {
      setGeocodeResults([]);
      setGeocodeLoading(false);
      return undefined;
    }
    const timer = setTimeout(async () => {
      geocodeAbort.current?.abort();
      const controller = new AbortController();
      geocodeAbort.current = controller;
      setGeocodeLoading(true);
      setGeocodeError('');
      try {
        const response = await fetch(nominatimUrl(query), { signal: controller.signal, headers: { Accept: 'application/json' } });
        if (!response.ok) throw new Error(response.status === 429 ? 'OpenStreetMap search is rate-limited. Try again shortly.' : `OpenStreetMap search returned ${response.status}.`);
        const results = await response.json();
        setGeocodeResults(Array.isArray(results) ? results : []);
      } catch (error) {
        if (error.name !== 'AbortError') {
          setGeocodeResults([]);
          setGeocodeError(error.message || 'OpenStreetMap search is unavailable right now.');
        }
      } finally {
        if (!controller.signal.aborted) setGeocodeLoading(false);
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [addForm.name, addForm.suggestionId, addOpen]);

  const updateSelected = (patch) => setDestinations((items) => updateDestination(items, selectedId, patch));
  const filtered = useMemo(() => destinations.filter((d) => (statusFilter === 'all' || d.status === statusFilter) && (moodFilter === 'all' || d.tags.includes(moodFilter))), [destinations, statusFilter, moodFilter]);
  const taken = destinations.filter((d) => d.status === 'been').length;
  const suggestions = useMemo(() => {
    const query = searchName(addForm.name);
    if (!query) return [];
    const local = STARTER.filter((item) => `${searchName(item.name)} ${searchName(item.region)}`.includes(query)).map((item) => ({ kind: 'local', item }));
    const remote = geocodeResults.map((item) => ({ kind: 'geocode', item }));
    return [...remote, ...local].filter((entry, index, list) => list.findIndex((candidate) => candidate.item.place_id ? candidate.item.place_id === entry.item.place_id : candidate.item.id === entry.item.id) === index).slice(0, 8);
  }, [addForm.name, geocodeResults]);
  const chooseSuggestion = (item) => {
    setAddForm({ name: item.name, region: item.region, type: item.type, lat: String(item.lat), lon: String(item.lon), suggestionId: item.id });
    setSuggestionIndex(-1);
  };
  const chooseGeocode = (result) => {
    setSelectedGeocode(result);
    setAddForm({ name: result.name || geocodeLabel(result), region: geocodeRegion(result), type: geocodeType(result), lat: String(Number(result.lat).toFixed(5)), lon: String(Number(result.lon).toFixed(5)), suggestionId: '' });
    setSuggestionIndex(-1);
    setGeocodeResults([]);
  };
  const onNameKeyDown = (event) => {
    if (!suggestions.length) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setSuggestionIndex((index) => (index + 1) % suggestions.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setSuggestionIndex((index) => (index - 1 + suggestions.length) % suggestions.length);
    } else if (event.key === 'Enter' && suggestionIndex >= 0) {
      event.preventDefault();
      const selectedSuggestion = suggestions[suggestionIndex];
      selectedSuggestion.kind === 'geocode' ? chooseGeocode(selectedSuggestion.item) : chooseSuggestion(selectedSuggestion.item);
    } else if (event.key === 'Escape') {
      setSuggestionIndex(-1);
    }
  };
  const createDraft = (event) => {
    event.preventDefault();
    const name = addForm.name.trim();
    if (!name) return;
    const type = addForm.type === 'road' ? 'road' : 'place';
    const lat = Number(addForm.lat), lon = Number(addForm.lon);
    const nextCoordinateErrors = {};
    if (addForm.lat.trim() === '' || !Number.isFinite(lat) || lat < -90 || lat > 90) nextCoordinateErrors.lat = 'Enter a latitude from -90 to 90.';
    if (addForm.lon.trim() === '' || !Number.isFinite(lon) || lon < -180 || lon > 180) nextCoordinateErrors.lon = 'Enter a longitude from -180 to 180.';
    setCoordinateErrors(nextCoordinateErrors);
    if (Object.keys(nextCoordinateErrors).length) return;
    const known = STARTER.find((item) => item.id === addForm.suggestionId) || STARTER.find((item) => searchName(item.name) === searchName(name));
    const existing = known && destinations.find((item) => item.id === known.id);
    if (existing) { setSelectedId(existing.id); setMobileSection('trip'); setAddOpen(false); return; }
    const flightLink = { label: 'Google Flights search (live fares not shown)', url: `https://www.google.com/travel/flights?q=${encodeURIComponent(`flights to ${name}`)}` };
    const geocodeLink = { label: 'OpenStreetMap place result', url: selectedGeocode ? `https://www.openstreetmap.org/?mlat=${selectedGeocode.lat}&mlon=${selectedGeocode.lon}#map=12/${selectedGeocode.lat}/${selectedGeocode.lon}` : 'https://www.openstreetmap.org/' };
    const next = normalized(known ? clone(known) : { id: `p${Date.now().toString(36)}`, name, region: addForm.region.trim(), type, lat, lon, status: 'dreaming', tags: [], spots: [], days: [], route: [], note: '', sourceLinks: [geocodeLink, flightLink], sourceGuidance: { summary: 'Place identity and coordinates were selected from OpenStreetMap. Climate enrichment is being fetched from Open-Meteo when available.', caveat: 'No itinerary or destination claims were invented for this place.', url: weatherSource(lat, lon), sourceLabel: 'Open-Meteo weather source', sourceNote: 'Coordinate-based weather source; current conditions are not a travel forecast or fare estimate.' } });
    setDestinations((items) => [...items, next]); setSelectedId(next.id); setMobileSection('trip'); setAddOpen(false);
    setAddForm({ name: '', region: '', type: 'place', lat: '', lon: '', suggestionId: '' });
    setCoordinateErrors({});
    setSuggestionIndex(-1);
    setSelectedGeocode(null);
    void enrichWeather(next.id, lat, lon);
  };
  const enrichWeather = async (id, lat, lon) => {
    try {
      const response = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&current=temperature_2m,relative_humidity_2m,precipitation,weather_code&timezone=auto`);
      if (!response.ok) throw new Error(`Open-Meteo returned ${response.status}.`);
      const data = await response.json();
      const current = data.current;
      if (!current) return;
      setDestinations((items) => items.map((item) => item.id === id ? { ...item, sourceGuidance: { ...item.sourceGuidance, summary: `Open-Meteo current conditions: ${current.temperature_2m}°C, ${current.relative_humidity_2m}% humidity, ${current.precipitation} mm precipitation.`, caveat: 'Current conditions are a sourced snapshot, not a month-by-month climate normal or fare forecast.', url: weatherSource(lat, lon), sourceLabel: 'Open-Meteo current weather', sourceNote: 'Fetched after adding this place from its selected coordinates.' } } : item));
    } catch (error) {
      setDestinations((items) => items.map((item) => item.id === id ? { ...item, sourceGuidance: { ...item.sourceGuidance, caveat: `Open-Meteo enrichment unavailable: ${error.message}. Coordinates and place identity remain sourced from OpenStreetMap.` } } : item));
    }
  };
  const addSpot = (event) => { event.preventDefault(); const input = event.currentTarget.elements.spot; if (input.value.trim()) { updateSelected({ spots: [...selected.spots, emptySpot(input.value.trim())] }); input.value = ''; } };
  const addDay = () => updateSelected({ days: [...selected.days, `Day ${selected.days.length + 1} · `] });
  const cycleMonth = (field, index) => {
    const cycle = field === 'tiers' ? '-LMP' : '-GOR', chars = Array.from((selected[field] || '').padEnd(12, '-')).slice(0, 12);
    chars[index] = cycle[(cycle.indexOf(chars[index]) + 1) % cycle.length]; updateSelected({ [field]: chars.join('') });
  };
  const changeField = (field, value) => updateSelected((destination) => ({
    [field]: typeof value === 'function' ? value(destination[field]) : value
  }));
  const removeSelected = () => {
    const rest = destinations.filter((d) => d.id !== selectedId);
    setDestinations(rest);
    setSelectedId(rest[0]?.id || null);
  };

  return <div className={cloudReady ? 'wrap' : 'auth-shell'} data-mobile-section={mobileSection} onClickCapture={(event) => {
    if (shouldNavigateToTripFromClick(event.target)) setMobileSection('trip');
  }}>
    <SupabaseSync destinations={destinations} onCloudApply={applyCloudDestinations} onNotebookOwnerChange={selectNotebookOwner} onReady={setCloudReady} onAccountState={setAccountState} />
    {cloudReady && <>
    <header className="mast">
      <div><p className="kicker">Field notebook for slow travel</p><h1>Postcard</h1><p className="thesis">Places I want to understand, not just visit.</p></div>
      <div className="mast-actions">
        <div className="stamp" aria-label={`${taken} of ${destinations.length} trips taken`}><span className="stamp-n">{taken}<i>/{destinations.length}</i></span><span className="stamp-l">trips taken</span></div>
        <div className="account-toolbar">
          {accountState?.statusLabel && <span className={`sync-indicator ${accountState.status || 'checking'}`} role="status"><span className="sync-dot" />{accountState.statusLabel}</span>}
          <button className="btn ghost sm profile-trigger" type="button" aria-label="Profile" aria-haspopup="dialog" onClick={openProfile}>
            <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="8" r="3.5" /><path d="M4.5 20c.7-4 3.2-6 7.5-6s6.8 2 7.5 6" /></svg>
            <span className="profile-trigger-label">Profile</span>
          </button>
        </div>
      </div>
    </header>
    {accountState?.message && <p className={`account-message ${accountState.messageKind}`} role={accountState.messageKind === 'error' || accountState.messageKind === 'conflict' ? 'alert' : 'status'}>{accountState.message}</p>}
    {accountState?.conflict && <div className="cloud-conflict" role="group" aria-label="Resolve notebook conflict">
      <strong>Both copies changed since their last sync.</strong><p>Choose the version to keep. Before replacing either copy, the other is saved in a local conflict backup on this device.</p>
      <div className="cloud-conflict-actions"><button className="btn sm" type="button" onClick={() => void accountState.resolveConflict('merge')}>Merge destinations</button><button className="btn ghost sm" type="button" onClick={() => void accountState.resolveConflict('local')}>Keep this device</button><button className="btn ghost sm" type="button" onClick={() => void accountState.resolveConflict('cloud')}>Use cloud copy</button></div>
    </div>}
    <section aria-label="World map"><div className="plate"><MapView destinations={destinations} selectedId={selectedId} onSelect={setSelectedId} /></div><div className="map-actions"><button className="btn sm" onClick={() => { setAddOpen(true); setCoordinateErrors({}); }}>＋ Add destination or trip</button></div>{addOpen && <form className="draft" onSubmit={createDraft}><label className="name-field">Name<input value={addForm.name} required autoFocus onKeyDown={onNameKeyDown} onChange={(e) => { setAddForm((form) => ({ ...form, name: e.target.value, suggestionId: '' })); setSelectedGeocode(null); setSuggestionIndex(-1); }} autoComplete="off" aria-controls="destination-suggestions" aria-activedescendant={suggestionIndex >= 0 ? `suggestion-${suggestions[suggestionIndex].item.place_id || suggestions[suggestionIndex].item.id}` : undefined} />{(suggestions.length > 0 || geocodeLoading || geocodeError) && <div className="suggestions" id="destination-suggestions" role="listbox" aria-label="OpenStreetMap and local destination suggestions">{geocodeLoading && <p className="suggestion-status">Searching OpenStreetMap…</p>}{geocodeError && <p className="suggestion-status error">{geocodeError}</p>}{suggestions.map((entry, index) => { const item = entry.item; const isGeocode = entry.kind === 'geocode'; const id = isGeocode ? item.place_id : item.id; const isInNotebook = destinations.some((destination) => destination.id === item.id); return <button type="button" role="option" id={`suggestion-${id}`} aria-selected={index === suggestionIndex} className={index === suggestionIndex ? 'active' : ''} key={`${entry.kind}-${id}`} onMouseDown={(event) => event.preventDefault()} onClick={() => isGeocode ? chooseGeocode(item) : chooseSuggestion(item)}><strong>{isGeocode ? geocodeLabel(item) : item.name}</strong><span>{isGeocode ? `${geocodeRegion(item)} · OpenStreetMap` : `${item.region}${isInNotebook ? ' · Already in notebook — open its complete card' : ''}`}</span></button>; })}<p className="suggestion-attribution">Search by OpenStreetMap Nominatim · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a></p></div>}{selectedGeocode && <small className="suggestion-note">Coordinates selected from OpenStreetMap. Open-Meteo weather enrichment will run after adding.</small>}</label><label>Region<input value={addForm.region} onChange={(e) => setAddForm((form) => ({ ...form, region: e.target.value }))} /></label><label>Type<select value={addForm.type} onChange={(e) => setAddForm((form) => ({ ...form, type: e.target.value }))}><option value="place">Place</option><option value="road">Road trip</option></select></label><label>Latitude<input value={addForm.lat} onChange={(e) => { setAddForm((form) => ({ ...form, lat: e.target.value })); setCoordinateErrors((errors) => ({ ...errors, lat: '' })); }} type="number" step="any" min="-90" max="90" inputMode="decimal" aria-invalid={Boolean(coordinateErrors.lat)} aria-describedby={coordinateErrors.lat ? 'latitude-error' : undefined} />{coordinateErrors.lat && <small className="field-error" id="latitude-error">{coordinateErrors.lat}</small>}</label><label>Longitude<input value={addForm.lon} onChange={(e) => { setAddForm((form) => ({ ...form, lon: e.target.value })); setCoordinateErrors((errors) => ({ ...errors, lon: '' })); }} type="number" step="any" min="-180" max="180" inputMode="decimal" aria-invalid={Boolean(coordinateErrors.lon)} aria-describedby={coordinateErrors.lon ? 'longitude-error' : undefined} />{coordinateErrors.lon && <small className="field-error" id="longitude-error">{coordinateErrors.lon}</small>}</label><button className="btn sm" type="submit">{addForm.suggestionId && destinations.some((destination) => destination.id === addForm.suggestionId) ? 'Open destination card' : 'Add to notebook'}</button><button type="button" className="btn ghost sm" onClick={() => setAddOpen(false)}>Cancel</button></form>}</section>
    <div className={`grid ${selected ? 'has-selection' : ''}`}><nav className="index"><div className="index-heading"><h2>Places index</h2><button className="btn ghost sm filter-toggle" type="button" aria-expanded={filtersOpen} onClick={() => setFiltersOpen((open) => !open)}>Filters</button></div>{filtersOpen && <div className="filter-panel"><p className="flabel">Status</p><div className="chips">{[['all','All'],...STATUSES].map(([key,label]) => <button key={key} className="chip" aria-pressed={statusFilter === key} onClick={() => setStatusFilter(key)}>{key !== 'all' && <span className="dotc" style={{ '--c': `var(--${key})` }} />}{label} {key === 'all' ? destinations.length : destinations.filter((d) => d.status === key).length}</button>)}</div><p className="flabel">Type</p><div className="chips">{[['all','All types'],...MOODS].map(([key,label]) => <button key={key} className="chip" aria-pressed={moodFilter === key} onClick={() => setMoodFilter(key)}>{label} {key === 'all' ? destinations.length : destinations.filter((d) => d.tags.includes(key)).length}</button>)}</div></div>}<div className="index-list"><ul className="rows">{filtered.length ? filtered.map((d) => <li key={d.id}><button className="row" aria-current={d.id === selectedId} onClick={() => setSelectedId(d.id)}><span className="dotc" style={{ '--c': `var(--${d.status})` }} /><span><span className="nm">{d.name}</span><span className="rg">{d.region}{d.type === 'road' ? ' · road trip' : ''}</span></span><span className="pr">{d.spots.filter((s) => s.done).length}/{d.spots.length}</span></button></li>) : <li className="none">Nothing matches these filters.</li>}</ul></div></nav>
      <main className="page">{selected ? <Destination d={selected} onField={changeField} onSpot={updateSelected} onAddSpot={addSpot} onAddDay={addDay} onCycle={cycleMonth} onRemove={removeSelected} /> : <p className="empty">No places yet. Use Add destination or trip to create your first one.</p>}</main>
    </div>
    <nav className="mobile-nav" aria-label="Notebook sections">
      <button type="button" aria-pressed={mobileSection === 'map'} onClick={() => setMobileSection('map')}>Map</button>
      <button type="button" aria-pressed={mobileSection === 'places'} onClick={() => setMobileSection('places')}>Places</button>
      <button type="button" aria-pressed={mobileSection === 'trip'} disabled={!selected} onClick={() => setMobileSection('trip')}>Trip details</button>
      <button type="button" aria-pressed={profileOpen} aria-haspopup="dialog" onClick={(event) => profileOpen ? setProfileOpen(false) : openProfile(event)}>Profile</button>
    </nav>
    {profileOpen && <div className="profile-backdrop" onClick={(event) => { if (event.target === event.currentTarget) setProfileOpen(false); }}>
      <section className="profile-dialog" role="dialog" aria-modal="true" aria-labelledby="profile-title" tabIndex="-1">
        <header className="profile-heading">
          <div><p className="eyebrow">Your field notebook</p><h2 id="profile-title">Profile</h2></div>
          <button ref={profileCloseRef} className="profile-close" type="button" aria-label="Close profile" onClick={() => setProfileOpen(false)}>×</button>
        </header>
        <section className="profile-section" aria-labelledby="profile-account-heading">
          <h3 id="profile-account-heading">Account information</h3>
          <dl className="profile-account">
            <div><dt>Signed in as</dt><dd>{accountState?.email || 'Email unavailable'}</dd></div>
            <div><dt>Notebook sync</dt><dd>{accountState?.statusLabel || (accountState?.status === 'success' ? 'Up to date' : 'Ready')}</dd></div>
          </dl>
          <button className="btn ghost sm" type="button" disabled={accountState?.busy} onClick={() => void accountState?.signOut?.()}>Sign out</button>
        </section>
        <section className="profile-section" aria-labelledby="profile-stats-heading">
          <h3 id="profile-stats-heading">Personal trip stats</h3>
          <p className="profile-note">Based on the destinations saved in this notebook.</p>
          <div className="profile-stats">
            <div><strong>{tripStats.destinationCount}</strong><span>Destinations</span></div>
            <div><strong>{tripStats.visitedCount}</strong><span>Been there</span></div>
            <div><strong>{tripStats.bookedCount}</strong><span>Booked</span></div>
            <div><strong>{tripStats.planningCount}</strong><span>Planning</span></div>
            <div><strong>{tripStats.dreamingCount}</strong><span>Dreaming</span></div>
            <div><strong>{tripStats.roadTripCount}</strong><span>Road trips</span></div>
          </div>
          <p className="profile-note">{tripStats.completedStopCount} of {tripStats.stopCount} saved stops checked off · {tripStats.itineraryDayCount} itinerary days</p>
        </section>
        <section className="profile-section" aria-labelledby="profile-theme-heading">
          <h3 id="profile-theme-heading">Appearance</h3>
          <fieldset className="profile-themes">
            <legend>Choose a theme</legend>
            <button type="button" className="profile-theme-choice" aria-pressed={theme === 'light'} onClick={() => setTheme('light')}><span className="theme-swatch light" aria-hidden="true" />Light mode</button>
            <button type="button" className="profile-theme-choice" aria-pressed={theme === 'dark'} onClick={() => setTheme('dark')}><span className="theme-swatch dark" aria-hidden="true" />Dark mode</button>
          </fieldset>
        </section>
      </section>
    </div>}
    </>}
  </div>;
}

function RouteEditor({ d, onField, onCancel, onSaved }) {
  const [draft, setDraft] = useState(() => (d.route || []).map((point, index) => ({
    name: d.routeNames?.[index] || `Stop ${index + 1}`,
    lat: point[0],
    lon: point[1]
  })));
  const [savedRoute, setSavedRoute] = useState(() => JSON.stringify(draft));

  useEffect(() => {
    const next = (d.route || []).map((point, index) => ({
      name: d.routeNames?.[index] || `Stop ${index + 1}`,
      lat: point[0],
      lon: point[1]
    }));
    setDraft(next);
    setSavedRoute(JSON.stringify(next));
  }, [d.route, d.routeNames]);

  const updateStop = (index, field, value) => {
    setDraft((items) => items.map((stop, stopIndex) => stopIndex === index ? { ...stop, [field]: value } : stop));
  };
  const moveStop = (index, direction) => {
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= draft.length) return;
    setDraft((items) => {
      const next = [...items];
      [next[index], next[nextIndex]] = [next[nextIndex], next[index]];
      return next;
    });
  };
  const removeStop = (index) => setDraft((items) => items.filter((_, stopIndex) => stopIndex !== index));
  const addStop = () => setDraft((items) => [...items, { name: `Stop ${items.length + 1}`, lat: 0, lon: 0 }]);
  const submit = (event) => {
    event.preventDefault();
    const route = draft.map((stop) => [Number(stop.lat), Number(stop.lon)]);
    const routeNames = draft.map((stop, index) => String(stop.name || '').trim() || `Stop ${index + 1}`);
    onField('route', route);
    onField('routeNames', routeNames);
    setSavedRoute(JSON.stringify(draft));
    onSaved?.();
  };
  const isDirty = JSON.stringify(draft) !== savedRoute;

  return <form className="route-editor" onSubmit={submit}>
    <div className="route-editor-heading"><div><strong>Edit route stops</strong><p>Add, remove, rename, or reorder stops. Save changes to update the route overview.</p></div><button type="button" className="btn ghost sm" onClick={addStop}>＋ Add stop</button></div>
    <ol className="route-editor-list">{draft.map((stop, index) => <li className="route-editor-stop" key={index}>
      <span className="num">{index + 1}</span>
      <label>Stop name<input value={stop.name} onChange={(event) => updateStop(index, 'name', event.target.value)} /></label>
      <label>Latitude<input type="number" step="0.01" min="-90" max="90" value={stop.lat} onChange={(event) => updateStop(index, 'lat', event.target.value)} /></label>
      <label>Longitude<input type="number" step="0.01" min="-180" max="180" value={stop.lon} onChange={(event) => updateStop(index, 'lon', event.target.value)} /></label>
      <div className="route-editor-actions"><button type="button" className="icon-btn" onClick={() => moveStop(index, -1)} disabled={index === 0} aria-label={`Move ${stop.name} up`}>↑</button><button type="button" className="icon-btn" onClick={() => moveStop(index, 1)} disabled={index === draft.length - 1} aria-label={`Move ${stop.name} down`}>↓</button><button type="button" className="icon-btn danger" onClick={() => removeStop(index)} aria-label={`Delete ${stop.name}`}>×</button></div>
    </li>)}</ol>
    {!draft.length && <p className="empty-note">No stops yet. Add the first stop to begin the route.</p>}
    <div className="route-editor-footer"><button className="btn sm" type="submit" disabled={!isDirty}>Save route changes</button><button type="button" className="btn ghost sm" onClick={onCancel}>Cancel</button>{isDirty && <span className="route-editor-dirty">Unsaved route changes</span>}</div>
  </form>;
}

function RoutePreview({ d }) {
  const [selectedStop, setSelectedStop] = useState(0);
  const distance = routeDistance(d.route);
  const stopName = d.routeNames?.[selectedStop] || `Stop ${selectedStop + 1}`;
  const stopPoint = d.route?.[selectedStop];
  return <div className="route-preview"><MapView destinations={[]} selectedId={null} onSelect={() => {}} route={d.route} selectedStop={selectedStop} onStopSelect={setSelectedStop} /><div className="route-stop-detail"><strong>Stop {selectedStop + 1}: {stopName}</strong>{stopPoint && <span>{coords(stopPoint[0], stopPoint[1])}</span>}</div><div className="route-summary"><strong>{d.route?.length || 0} stops</strong><span>≈ {Math.round(distance).toLocaleString()} mi</span><span>≈ {formatDuration(routeTime(d.route))} driving time</span></div><p className="route-help">Click a numbered stop to see its name and coordinates. Distance and time are a key-free estimate based on straight-line segments at an average 48 mph. Actual roads, traffic, and stops will vary.</p></div>;
}

function Destination({ d, onField, onSpot, onAddSpot, onAddDay, onCycle, onRemove }) {
  const [confirm, setConfirm] = useState(false);
  const [editingRoute, setEditingRoute] = useState(false);
  useEffect(() => setConfirm(false), [d.id]);
  const toggleTag = (tag) => onField('tags', d.tags.includes(tag) ? d.tags.filter((t) => t !== tag) : [...d.tags, tag]);
  const destinationKind = d.type === 'road' ? 'road trip' : 'place';
  return <><header className="destination-header"><div><p className="eyebrow">{d.region} · {coords(d.lat, d.lon)}</p><h2><span className="hl">{d.name}</span></h2></div><div className="remove-control">{confirm ? <span className="remove-confirm">Remove this {destinationKind}? <button className="link danger" onClick={onRemove}>Yes, remove</button> <button className="link" onClick={() => setConfirm(false)}>Keep it</button></span> : <button className="link danger remove-action" type="button" aria-label={`Remove this ${destinationKind}`} title={`Remove this ${destinationKind}`} onClick={() => setConfirm(true)}>Remove this {destinationKind}</button>}</div></header>
    <div className="seg">{STATUSES.map(([key,label]) => <button key={key} className="st" style={{ '--c': `var(--${key})` }} aria-pressed={d.status === key} onClick={() => onField('status', key)}>{label}</button>)}</div>
    <section><h3>Places to visit <span className="cnt">{d.spots.filter((s) => s.done).length} of {d.spots.length}</span></h3>{d.spots.length ? <ul className="checks">{d.spots.map((spot, i) => <li key={`${spot.text}-${i}`}><label><input type="checkbox" checked={spot.done} onChange={(e) => onSpot({ spots: d.spots.map((s, index) => index === i ? { ...s, done: e.target.checked } : s) })} /><span>{spot.text}</span></label><button className="x" onClick={() => onSpot({ spots: d.spots.filter((_, index) => index !== i) })}>×</button></li>)}</ul> : <p className="empty-note">Nothing on the list yet.</p>}<form className="addrow" onSubmit={onAddSpot}><input name="spot" placeholder="Add a specific place" aria-label="Add a place to visit" /><button className="btn ghost sm">Add</button></form></section>
    <section><h3>Food <span className="cnt">{d.food.filter((item) => item.done).length} of {d.food.length}</span></h3><p className="food-help">Collect local dishes, food markets, restaurants, and culinary experiences to try.</p>{d.food.length ? <ul className="checks">{d.food.map((item, index) => <li key={`${item.text}-${index}`}><label><input type="checkbox" checked={item.done} onChange={(event) => onSpot({ food: d.food.map((entry, entryIndex) => entryIndex === index ? { ...entry, done: event.target.checked } : entry) })} /><span>{item.text}</span></label><button className="x" type="button" aria-label={`Remove food idea ${index + 1}`} onClick={() => onSpot({ food: d.food.filter((_, entryIndex) => entryIndex !== index) })}>×</button></li>)}</ul> : <p className="empty-note">No food ideas yet. Add your own as you research; recommendations are not prefilled without supporting source material.</p>}<form className="addrow" onSubmit={(event) => { event.preventDefault(); const input = event.currentTarget.elements.food; if (input.value.trim()) { onSpot({ food: [...d.food, emptySpot(input.value.trim())] }); input.value = ''; } }}><input name="food" placeholder="Add a dish, market, restaurant, or experience" aria-label="Add a food idea" /><button className="btn ghost sm">Add</button></form></section>
    {d.type === 'road' && <section><div className="route-section-heading"><h3>Route overview <span className="cnt">{d.route?.length || 0} stops</span></h3><button className="btn ghost sm" type="button" onClick={() => setEditingRoute((open) => !open)}>{editingRoute ? 'Close editor' : 'Edit route'}</button></div>{editingRoute && <RouteEditor d={d} onField={onField} onCancel={() => setEditingRoute(false)} onSaved={() => setEditingRoute(false)} />}<RoutePreview d={d} /></section>}
    <section><h3>Rough itinerary</h3>{d.days.length ? <ul className="days">{d.days.map((day, i) => <li key={i}><textarea rows="1" value={day} onChange={(e) => onField('days', (days) => days.map((line, index) => index === i ? e.target.value : line))} aria-label={`Itinerary line ${i + 1}`} /><button className="x" onClick={() => onField('days', (days) => days.filter((_, index) => index !== i))}>×</button></li>)}</ul> : <p className="empty-note">No itinerary yet. Sketch it one day at a time.</p>}<div className="addrow"><button className="btn ghost sm" onClick={onAddDay}>Add a day</button></div></section>
    <section><h3>When to go</h3>{d.sourceGuidance && <div className="source-guidance"><strong>Sourced climate guidance</strong><p>{d.sourceGuidance.summary}</p><small>{d.sourceGuidance.caveat}</small><div className="source-actions"><a href={d.sourceGuidance.url} target="_blank" rel="noreferrer">{d.sourceGuidance.sourceLabel || 'Open climate source'} ↗</a>{d.sourceGuidance.fallbackUrl && <a href={d.sourceGuidance.fallbackUrl} target="_blank" rel="noreferrer">Search alternate climate sources ↗</a>}</div>{d.sourceGuidance.sourceNote && <small>{d.sourceGuidance.sourceNote}</small>}</div>}<div className="strip" aria-label="Monthly seasonal planner">{MONTHS.map((month, i) => { const priceCode = d.seasonProfile?.pricePattern?.[i] || d.tiers[i] || '-'; const priceLabel = TIER_LABELS[priceCode] || 'not set'; const weatherCode = d.seasonProfile?.weatherPattern?.[i] || d.wx[i]; const monthNote = d.seasonProfile?.monthLevelSupported ? 'source-backed month detail' : 'editorial month estimate based on broad seasonal guidance'; return <div className="mo" key={month}><span className="month-name" title={month}><span className="month-full">{month}</span><span className="month-short" aria-hidden="true">{month.slice(0, 3)}</span></span><span className="mt" data-v={priceCode} aria-label={`${month}: ${priceLabel}; ${monthNote}`} title={`${month}: ${priceLabel} · ${monthNote}`}>{MONTH_LETTERS[i]}</span><span className="mw" aria-label={`${month} weather: ${WEATHER_LABELS[weatherCode] || 'not set'}; ${monthNote}`} title={`${month} weather: ${WEATHER_LABELS[weatherCode] || 'not set'} · ${monthNote}`}>{WEATHER_GLYPHS[weatherCode] || '·'}</span></div>; })}</div><ul className="legend"><li><span className="sw" style={{ '--c': 'var(--tl)' }} />Cheap/Shoulder season</li><li><span className="sw" style={{ '--c': 'var(--tm)' }} />Middle/Mixed</li><li><span className="sw" style={{ '--c': 'var(--tp)' }} />Expensive/Peak season</li><li>☀ sun / drier</li><li>☔ rain / wetter</li><li>❄ snow / colder</li></ul><p className="budget-suggestion"><strong>Lower-cost planning:</strong> {budgetSummary(d)}</p><div className="when"><label>My seasonal planning note</label><textarea rows="2" value={d.when || ''} onChange={(e) => onField('when', e.target.value)} /></div></section>
    <section><h3>What pulls me</h3><div className="tags">{MOODS.map(([key,label]) => <button key={key} className="tg" aria-pressed={d.tags.includes(key)} onClick={() => toggleTag(key)}>{label}</button>)}</div></section>
    <section><h3>My note</h3><textarea className="hand" rows="2" value={d.note || ''} onChange={(e) => onField('note', e.target.value)} placeholder="Why this place? What do I hope to feel there?" />{d.sourceLinks?.length > 0 && <div className="sources"><span className="source-label">Planning starting points</span>{d.sourceLinks.map((source) => <a key={source.url} href={source.url} target="_blank" rel="noreferrer">{source.label} ↗</a>)}</div>}</section>
  </>;
}

createRoot(document.getElementById('root')).render(<App />);
