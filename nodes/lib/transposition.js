// Plane of array irradiance from the Open-Meteo radiation components, with the Hay-Davies sky
// diffuse model and an optional incidence angle modifier. Open-Meteo's own global tilted irradiance
// uses the isotropic sky model, which overestimates planes facing away from the sun and
// underestimates planes facing it.

const rad = (deg) => (deg * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;

// solarPosition returns zenith and azimuth (degrees, azimuth clockwise from north) for a unix
// time in seconds, using the NOAA solar position algorithm.
function solarPosition(unix, lat, lon) {
    const jc = (unix / 86400 + 2440587.5 - 2451545) / 36525;
    const l0 = (280.46646 + jc * (36000.76983 + jc * 0.0003032)) % 360;
    const m = 357.52911 + jc * (35999.05029 - 0.0001537 * jc);
    const e = 0.016708634 - jc * (0.000042037 + 0.0000001267 * jc);
    const c =
        Math.sin(rad(m)) * (1.914602 - jc * (0.004817 + 0.000014 * jc)) +
        Math.sin(rad(2 * m)) * (0.019993 - 0.000101 * jc) +
        Math.sin(rad(3 * m)) * 0.000289;
    const omega = 125.04 - 1934.136 * jc;
    const lambda = l0 + c - 0.00569 - 0.00478 * Math.sin(rad(omega));
    const eps0 = 23 + (26 + (21.448 - jc * (46.815 + jc * (0.00059 - jc * 0.001813))) / 60) / 60;
    const eps = eps0 + 0.00256 * Math.cos(rad(omega));
    const decl = Math.asin(Math.sin(rad(eps)) * Math.sin(rad(lambda)));
    const y = Math.tan(rad(eps / 2)) ** 2;
    const eqTime =
        4 *
        deg(
            y * Math.sin(2 * rad(l0)) -
                2 * e * Math.sin(rad(m)) +
                4 * e * y * Math.sin(rad(m)) * Math.cos(2 * rad(l0)) -
                0.5 * y * y * Math.sin(4 * rad(l0)) -
                1.25 * e * e * Math.sin(2 * rad(m)),
        );
    const minutes = ((unix % 86400) + 86400) % 86400 / 60;
    const trueSolarTime = (((minutes + eqTime + 4 * lon) % 1440) + 1440) % 1440;
    const hourAngle = trueSolarTime / 4 - 180;

    const phi = rad(lat);
    const cosZenith = Math.min(1, Math.max(-1, Math.sin(phi) * Math.sin(decl) + Math.cos(phi) * Math.cos(decl) * Math.cos(rad(hourAngle))));
    const zenith = deg(Math.acos(cosZenith));

    const denom = Math.cos(phi) * Math.sin(rad(zenith));
    let azimuth = 180;
    if (Math.abs(denom) > 1e-9) {
        const a = deg(Math.acos(Math.min(1, Math.max(-1, (Math.sin(phi) * cosZenith - Math.sin(decl)) / denom))));
        azimuth = hourAngle > 0 ? (a + 180) % 360 : (540 - a) % 360;
    }

    return { zenith, azimuth };
}

// physicalIam is the transmission relative to normal incidence through the module glass
// (Fresnel reflection and absorption, n = 1.526, K = 4/m, L = 2 mm), as pvlib.iam.physical.
function physicalIam(aoi) {
    if (aoi >= 90) {return 0;}
    const n = 1.526;
    const kl = 4 * 0.002;
    const cos1 = Math.cos(rad(aoi));
    const sin2 = Math.sin(rad(aoi)) / n;
    const cos2 = Math.sqrt(1 - sin2 * sin2);
    const rs = ((cos1 - n * cos2) / (cos1 + n * cos2)) ** 2;
    const rp = ((cos2 - n * cos1) / (cos2 + n * cos1)) ** 2;
    const r0 = ((1 - n) / (1 + n)) ** 2;
    const tau = (((1 - rs) + (1 - rp)) / 2) * Math.exp(-kl / cos2);
    return tau / ((1 - r0) * Math.exp(-kl));
}

// diffuseIam approximates the incidence angle loss of sky and ground diffuse light
const diffuseIam = 0.95;

// planeIrradiance returns the irradiance on the module plane in W/m² for a unix time in seconds.
// az follows the Open-Meteo convention: 0 = south, -90 = east, 90 = west.
function planeIrradiance({ unix, lat, lon, tilt, az, ghi, dni, dhi, albedo = 0.2, iam = false }) {
    const { zenith, azimuth } = solarPosition(unix, lat, lon);
    if (zenith >= 90 || ghi <= 0) {return 0;}

    const beta = rad(tilt);
    const cosAoi =
        Math.cos(rad(zenith)) * Math.cos(beta) + Math.sin(rad(zenith)) * Math.sin(beta) * Math.cos(rad(azimuth - (180 + az)));
    const aoi = deg(Math.acos(Math.min(1, Math.max(-1, cosAoi))));

    const date = new Date(unix * 1000);
    const doy = (Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) - Date.UTC(date.getUTCFullYear(), 0, 0)) / 86400000;
    const extra = 1367 * (1 + 0.033 * Math.cos((2 * Math.PI * doy) / 365));

    // Hay-Davies: circumsolar share follows the anisotropy index, the rest is isotropic
    const ai = Math.min(1, Math.max(0, dni / extra));
    const rb = Math.max(cosAoi, 0) / Math.max(Math.cos(rad(zenith)), 0.01745);
    const sky = dhi * (ai * rb + (1 - ai) * (1 + Math.cos(beta)) / 2);
    const ground = ghi * albedo * (1 - Math.cos(beta)) / 2;
    const beam = dni * Math.max(cosAoi, 0);

    if (!iam) {return beam + sky + ground;}
    return beam * physicalIam(aoi) + (sky + ground) * diffuseIam;
}

module.exports = { solarPosition, physicalIam, planeIrradiance };
