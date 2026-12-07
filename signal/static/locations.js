/* Headline mentions are approximate, not verified article locations. */
(function (root) {
  const places = [
    ['New York', 40.71, -74.01], ['Los Angeles', 34.05, -118.24], ['San Francisco', 37.77, -122.42],
    ['Washington, D.C.', 38.91, -77.04, ['Washington, D.C.', 'Washington DC']], ['Chicago', 41.88, -87.63],
    ['Boston', 42.36, -71.06], ['Seattle', 47.61, -122.33], ['Miami', 25.76, -80.19],
    ['Houston', 29.76, -95.37], ['Atlanta', 33.75, -84.39], ['Philadelphia', 39.95, -75.17],
    ['California', 36.78, -119.42], ['Texas', 31.97, -99.9], ['Florida', 27.66, -81.52],
    ['Iowa', 41.88, -93.1], ['Alaska', 64.2, -149.49], ['Hawaii', 20.8, -156.33],
    ['Arizona', 34.05, -111.09], ['Colorado', 39.11, -105.36], ['Michigan', 44.31, -85.6],
    ['Minnesota', 46.73, -94.69], ['Ohio', 40.42, -82.91], ['Pennsylvania', 41.2, -77.19],
    ['North Carolina', 35.76, -79.02], ['South Carolina', 33.84, -81.16], ['Virginia', 37.43, -78.66],
    ['United States', 39.83, -98.58, ['United States', 'U.S.', 'U.S.A.', 'USA', 'America']],
    ['Toronto', 43.65, -79.38], ['Ottawa', 45.42, -75.7], ['Vancouver', 49.28, -123.12],
    ['Canada', 56.13, -106.35], ['Mexico City', 19.43, -99.13], ['Mexico', 23.63, -102.55],
    ['Brazil', -14.24, -51.93], ['Argentina', -38.42, -63.62], ['Venezuela', 6.42, -66.59],
    ['Colombia', 4.57, -74.3], ['Cuba', 21.52, -77.78], ['Haiti', 18.97, -72.29],
    ['London', 51.51, -0.13], ['United Kingdom', 54.0, -2.0, ['United Kingdom', 'Britain', 'British', 'U.K.']],
    ['Paris', 48.86, 2.35], ['France', 46.23, 2.21], ['Berlin', 52.52, 13.4], ['Germany', 51.17, 10.45],
    ['Rome', 41.9, 12.5], ['Italy', 41.87, 12.57], ['Madrid', 40.42, -3.7], ['Spain', 40.46, -3.75],
    ['Portugal', 39.4, -8.22], ['Ireland', 53.14, -7.69], ['Poland', 51.92, 19.15],
    ['Ukraine', 48.38, 31.17], ['Kyiv', 50.45, 30.52, ['Kyiv', 'Kiev']], ['Moscow', 55.76, 37.62],
    ['Russia', 61.52, 105.32], ['Sweden', 60.13, 18.64], ['Norway', 60.47, 8.47], ['Finland', 61.92, 25.75],
    ['Greece', 39.07, 21.82], ['Switzerland', 46.82, 8.23], ['Netherlands', 52.13, 5.29],
    ['Israel', 31.05, 34.85], ['Gaza', 31.42, 34.37], ['West Bank', 31.95, 35.23],
    ['Jerusalem', 31.77, 35.21], ['Lebanon', 33.85, 35.86], ['Syria', 34.8, 38.99],
    ['Iran', 32.43, 53.69], ['Iraq', 33.22, 43.68], ['Saudi Arabia', 23.89, 45.08],
    ['Yemen', 15.55, 48.52], ['Qatar', 25.35, 51.18], ['Egypt', 26.82, 30.8],
    ['South Africa', -30.56, 22.94], ['Nigeria', 9.08, 8.68], ['Kenya', -0.02, 37.91],
    ['Sudan', 12.86, 30.22], ['Ethiopia', 9.15, 40.49], ['Somalia', 5.15, 46.2],
    ['China', 35.86, 104.2], ['Beijing', 39.9, 116.41], ['Shanghai', 31.23, 121.47],
    ['Hong Kong', 22.32, 114.17], ['Taiwan', 23.7, 120.96], ['Japan', 36.2, 138.25],
    ['Tokyo', 35.68, 139.69], ['South Korea', 35.91, 127.77], ['North Korea', 40.34, 127.51],
    ['India', 20.59, 78.96], ['New Delhi', 28.61, 77.21], ['Pakistan', 30.38, 69.35],
    ['Afghanistan', 33.94, 67.71], ['Bangladesh', 23.68, 90.36], ['Indonesia', -0.79, 113.92],
    ['Philippines', 12.88, 121.77], ['Vietnam', 14.06, 108.28], ['Thailand', 15.87, 100.99],
    ['Singapore', 1.35, 103.82], ['Australia', -25.27, 133.78], ['Sydney', -33.87, 151.21],
    ['New Zealand', -40.9, 174.89]
  ].map(([name, lat, lng, aliases]) => ({ name, lat, lng, aliases: aliases || [name] }));

  function locationsForHeadline(title) {
    // RSS titles append the publisher after a spaced dash; it is not the story's location.
    const headline = title.replace(/\s+-\s+[^-]+$/, '');
    return places.filter((place) => place.aliases.some((alias) => {
      const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}(?=$|[^\\p{L}\\p{N}])`, 'u').test(headline);
    }));
  }

  root.SignalLocations = { locationsForHeadline };
  if (typeof module !== 'undefined') module.exports = root.SignalLocations;
})(typeof window === 'undefined' ? globalThis : window);
