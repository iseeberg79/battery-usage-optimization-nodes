const { solarPosition, physicalIam, planeIrradiance } = require("../nodes/lib/transposition");

const lat = 53.39;
const lon = 7.34;
const unix = (iso) => Date.parse(iso) / 1000;

// references from pvlib 0.16: solarposition (nrel_numpy), irradiance.get_total_irradiance(model="haydavies", albedo=0.2),
// iam.physical on the beam and 0.95 on the diffuse part
const cases = [
    { name: "west roof, winter morning", iso: "2026-11-15T09:07:30Z", ghi: 250, dni: 400, dhi: 120, az: 60, zenith: 77.007, azimuth: 149.027, poa: 152.16, poaIam: 122.73 },
    { name: "west roof, winter afternoon", iso: "2026-11-15T13:37:30Z", ghi: 220, dni: 500, dhi: 80, az: 60, zenith: 78.22, azimuth: 214.276, poa: 566.61, poaIam: 556.62 },
    { name: "south roof, summer noon", iso: "2026-06-21T11:00:00Z", ghi: 850, dni: 750, dhi: 150, az: -5, zenith: 30.576, azimuth: 165.255, poa: 879.43, poaIam: 870.24 },
];

describe("transposition", () => {
    test.each(cases)("solar position: $name", ({ iso, zenith, azimuth }) => {
        const p = solarPosition(unix(iso), lat, lon);
        expect(Math.abs(p.zenith - zenith)).toBeLessThan(0.05);
        expect(Math.abs(p.azimuth - azimuth)).toBeLessThan(0.05);
    });

    test.each(cases)("Hay-Davies: $name", ({ iso, ghi, dni, dhi, az, poa, poaIam }) => {
        const args = { unix: unix(iso), lat, lon, tilt: 50, az, ghi, dni, dhi };
        expect(planeIrradiance(args)).toBeCloseTo(poa, 0);
        expect(planeIrradiance({ ...args, iam: true })).toBeCloseTo(poaIam, 0);
    });

    test("no irradiance at night", () => {
        expect(planeIrradiance({ unix: unix("2026-11-15T23:00:00Z"), lat, lon, tilt: 50, az: 60, ghi: 0, dni: 0, dhi: 0 })).toBe(0);
    });

    test("incidence angle modifier", () => {
        expect(physicalIam(0)).toBeCloseTo(1, 6);
        expect(physicalIam(60)).toBeGreaterThan(0.9);
        expect(physicalIam(85)).toBeLessThan(0.5);
        expect(physicalIam(90)).toBe(0);
    });
});
