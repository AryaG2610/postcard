export function summarizeNotebook(destinations) {
  const trips = Array.isArray(destinations) ? destinations : [];
  const stops = trips.flatMap((trip) => Array.isArray(trip.spots) ? trip.spots : []);

  return {
    destinationCount: trips.length,
    dreamingCount: trips.filter((trip) => trip.status === 'dreaming').length,
    planningCount: trips.filter((trip) => trip.status === 'planning').length,
    bookedCount: trips.filter((trip) => trip.status === 'booked').length,
    visitedCount: trips.filter((trip) => trip.status === 'been').length,
    roadTripCount: trips.filter((trip) => trip.type === 'road').length,
    itineraryDayCount: trips.reduce((count, trip) => count + (Array.isArray(trip.days) ? trip.days.length : 0), 0),
    completedStopCount: stops.filter((stop) => stop?.done).length,
    stopCount: stops.length
  };
}
