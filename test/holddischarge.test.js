jest.mock("axios");
const axios = require("axios");

function load(module) {
    let ctor;
    const RED = {
        nodes: {
            createNode: (node) => Object.assign(node, { on: (e, f) => (node.input = f), send: jest.fn(), error: jest.fn(), warn: jest.fn(), status: jest.fn() }),
            registerType: (t, f) => (ctor = f),
        },
    };
    require(module)(RED);
    return (config = {}) => {
        const node = {};
        ctor.call(node, config);
        return node;
    };
}

describe("holddischarge (evcc-io/evcc#36103)", () => {
    const controlBattery = load("../nodes/controlBattery");

    test.each(["hold", "holddischarge"])("ControlBattery outputs holddischarge for batterymode %s", (batterymode) => {
        const node = controlBattery();
        node.input({ optimize: true, batterymode, evccBatteryMode: "normal", price: 0.3 });
        const outputs = node.send.mock.calls[0][0];
        expect(outputs[1].payload).toBe("holddischarge");
        expect(outputs[3].targetMode).toBe("holddischarge");
    });

    test("ControlBattery treats evcc hold and holddischarge as the same mode", () => {
        const node = controlBattery();
        node.input({ optimize: true, batterymode: "holddischarge", evccBatteryMode: "hold", price: 0.3 });
        const outputs = node.send.mock.calls[0][0];
        expect(outputs[1].payload).toBe("holddischarge");
        expect(outputs[3].targetMode).toBe("holddischarge");
        expect(outputs[3].changed).toBe(false);
    });

    test("EvoptBatteryMode outputs holddischarge when the battery is idle", async () => {
        axios.get.mockResolvedValueOnce({
            data: { evopt: { res: { batteries: [{ charging_power: [0], discharging_power: [0], state_of_charge: [5000] }], grid_import: [100], grid_export: [0] } } },
        });
        const node = load("../nodes/evoptBatteryMode")();
        await node.input({});
        const outputs = node.send.mock.calls[0][0];
        expect(outputs.find((o) => o && o.payload !== undefined).payload).toBe("holddischarge");
    });
});
