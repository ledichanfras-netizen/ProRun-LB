import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGpxDocument,
  buildStravaActivityToRouteData,
  buildTcxDocument,
  extractGpxMetadata,
  inferStravaSportType,
  inferTcxSport,
  inferWorkoutTypeFromStrava,
  parseDurationTextToSeconds,
  parseTcxWorkout,
} from '../utils/workoutExport';
import { encodePolyline } from '../utils/gpsUtils';

test('buildTcxDocument generates valid Garmin/Strava TCX XML with half-cadence conversion', () => {
  const xml = buildTcxDocument({
    title: 'Rodagem no Parque',
    workoutType: 'Rodagem',
    date: '2026-11-30',
    startTime: '06:30',
    distanceKm: 5.0,
    durationSeconds: 1500,
    avgHeartRate: 154,
    maxHeartRate: 168,
    calories: 360,
    feedback: 'Sensação excelente',
    route: {
      points: [
        [-23.55052, -46.633308],
        [-23.55252, -46.635308],
        [-23.55452, -46.637308],
      ],
      avgCadence: 180,
      telemetrySamples: [
        {
          distanceKm: 0,
          durationSeconds: 0,
          paceSeconds: 300,
          paceFormatted: '05:00',
          cadenceSpm: 178,
          altitudeMeters: 760,
          calories: 0,
          heartRate: 140,
        },
        {
          distanceKm: 2.5,
          durationSeconds: 750,
          paceSeconds: 300,
          paceFormatted: '05:00',
          cadenceSpm: 180,
          altitudeMeters: 765,
          calories: 180,
          heartRate: 156,
        },
        {
          distanceKm: 5.0,
          durationSeconds: 1500,
          paceSeconds: 300,
          paceFormatted: '05:00',
          cadenceSpm: 184,
          altitudeMeters: 770,
          calories: 360,
          heartRate: 168,
        },
      ],
    },
  });

  assert.match(xml, /<TrainingCenterDatabase /);
  assert.match(xml, /<Activity Sport="Running">/);
  assert.match(xml, /<TotalTimeSeconds>1500<\/TotalTimeSeconds>/);
  assert.match(xml, /<DistanceMeters>5000<\/DistanceMeters>/);
  assert.match(xml, /<LatitudeDegrees>-23\.550520<\/LatitudeDegrees>/);
  assert.match(xml, /<HeartRateBpm><Value>156<\/Value><\/HeartRateBpm>/);
  // Garmin TCX RunCadence uses strides/min (half of ProRun SPM)
  assert.match(xml, /<ns3:RunCadence>89<\/ns3:RunCadence>/);
  assert.match(xml, /<ns3:RunCadence>90<\/ns3:RunCadence>/);
  assert.match(xml, /<ns3:RunCadence>92<\/ns3:RunCadence>/);
  assert.match(xml, /<Notes>Rodagem no Parque — Sensação excelente<\/Notes>/);
});

test('buildTcxDocument supports indoor/manual fallback without GPS points', () => {
  const xml = buildTcxDocument({
    title: 'Esteira 40min',
    workoutType: 'Fortalecimento',
    date: '2026-11-30',
    distanceKm: 0,
    durationSeconds: 2400,
    avgHeartRate: 132,
  });

  assert.match(xml, /<Activity Sport="Other">/);
  assert.match(xml, /<Trackpoint>/);
  assert.doesNotMatch(xml, /<Position>/);
  assert.match(xml, /<HeartRateBpm><Value>132<\/Value><\/HeartRateBpm>/);
});

test('buildGpxDocument emits GPX 1.1 trackpoints and throws cleanly without GPS points', () => {
  const gpx = buildGpxDocument({
    title: 'Longão <Dom>',
    workoutType: 'Longão',
    date: '2026-11-29',
    distanceKm: 10,
    durationSeconds: 3200,
    avgHeartRate: 158,
    route: {
      points: [
        [-23.55, -46.63],
        [-23.56, -46.64],
      ],
      avgCadence: 176,
    },
  });

  assert.match(gpx, /<gpx version="1\.1"/);
  assert.match(gpx, /<name>Longão &lt;Dom&gt;<\/name>/);
  assert.match(gpx, /<trkpt lat="-23\.550000" lon="-46\.630000">/);
  assert.match(gpx, /<gpxtpx:hr>158<\/gpxtpx:hr>/);
  assert.match(gpx, /<gpxtpx:cad>88<\/gpxtpx:cad>/);

  assert.throws(
    () =>
      buildGpxDocument({
        title: 'Sem GPS',
        distanceKm: 5,
        durationSeconds: 1800,
      }),
    /não possui rota GPS/i
  );
});

test('buildStravaActivityToRouteData normalizes polyline, splits, telemetry, and doubles Strava running cadence', () => {
  const poly = encodePolyline([
    [-23.5505, -46.6333],
    [-23.555, -46.638],
    [-23.56, -46.643],
  ]);

  const route = buildStravaActivityToRouteData(
    {
      id: 987654321,
      name: 'Treino Intervalado',
      sport_type: 'Run',
      distance: 2100,
      moving_time: 600,
      elapsed_time: 615,
      average_heartrate: 164,
      max_heartrate: 181,
      average_cadence: 88,
      total_elevation_gain: 24,
      max_speed: 4.5,
      start_date: '2026-11-30T09:00:00Z',
      map: { summary_polyline: poly },
    },
    {
      time: { data: [0, 150, 300, 450, 600] },
      distance: { data: [0, 520, 1050, 1580, 2100] },
      altitude: { data: [750, 754, 760, 758, 762] },
      heartrate: { data: [145, 160, 166, 170, 178] },
      cadence: { data: [85, 88, 89, 88, 90] },
    },
    72
  );

  assert.equal(route.source, 'strava_sync');
  assert.equal(route.stravaActivityId, 987654321);
  assert.equal(route.totalDistanceKm, 2.1);
  assert.equal(route.totalDurationSeconds, 600);
  assert.equal(route.avgHeartRate, 164);
  assert.equal(route.maxHeartRate, 181);
  assert.equal(route.avgCadence, 176);
  assert.equal(route.maxSpeedKmh, 16.2);
  assert.ok(route.points.length >= 2);
  assert.ok((route.kmSplits?.length || 0) >= 2);
  assert.equal(route.kmSplits?.[0].km, 1);
  assert.ok((route.telemetrySamples?.length || 0) >= 2);
});

test('sport mapping and duration parsing helpers behave consistently', () => {
  assert.equal(inferStravaSportType('Fortalecimento'), 'WeightTraining');
  assert.equal(inferStravaSportType('Ciclismo'), 'Ride');
  assert.equal(inferTcxSport('Ciclismo'), 'Biking');
  assert.equal(inferTcxSport('Natação'), 'Other');
  assert.equal(inferWorkoutTypeFromStrava('Run', 'Longão de Domingo'), 'Longão');
  assert.equal(inferWorkoutTypeFromStrava('WeightTraining', 'Core'), 'Fortalecimento');
  assert.equal(parseDurationTextToSeconds('01:05:30'), 3930);
  assert.equal(parseDurationTextToSeconds('28:15'), 1695);
});

test('extractGpxMetadata and parseTcxWorkout round-trip exported GPX and TCX files cleanly', () => {
  const gpx = buildGpxDocument({
    title: 'Rodagem Matinal & Solta',
    workoutType: 'Rodagem',
    date: '2026-12-01',
    startTime: '06:45',
    distanceKm: 4.2,
    durationSeconds: 1260,
    route: {
      points: [
        [-23.55, -46.63],
        [-23.56, -46.64],
      ],
    },
  });
  const gpxMeta = extractGpxMetadata(gpx);
  assert.equal(gpxMeta.title, 'Rodagem Matinal & Solta');
  assert.match(gpxMeta.date || '', /^\d{4}-\d{2}-\d{2}$/);
  assert.match(gpxMeta.startTime || '', /^\d{2}:\d{2}$/);

  const tcx = buildTcxDocument({
    title: 'Limiar na Pista',
    workoutType: 'Limiar',
    date: '2026-12-01',
    startTime: '07:00',
    distanceKm: 5.0,
    durationSeconds: 1200,
    avgHeartRate: 171,
    maxHeartRate: 183,
    calories: 380,
    feedback: 'Ritmo firme',
    route: {
      points: [
        [-23.5505, -46.6333],
        [-23.5605, -46.6433],
        [-23.5705, -46.6533],
      ],
      avgCadence: 182,
    },
  });

  const parsedTcx = parseTcxWorkout(tcx, 70);
  assert.equal(parsedTcx.title, 'Limiar na Pista');
  assert.equal(parsedTcx.distanceKm, 5);
  assert.equal(parsedTcx.durationSeconds, 1200);
  assert.equal(parsedTcx.avgHeartRate, 171);
  assert.equal(parsedTcx.routeData.avgCadence, 182);
  assert.equal(parsedTcx.routeData.points.length, 3);
  assert.ok((parsedTcx.routeData.kmSplits?.length || 0) >= 4);
});

