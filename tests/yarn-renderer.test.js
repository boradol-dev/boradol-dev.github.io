const assert = require("node:assert/strict");

global.window = global;
global.THREE = require("../three.min.js");
require("../ThreeJsYarnRenderer.js");

const renderer = Object.create(ThreeJsYarnRenderer.prototype);
renderer.root = new THREE.Group();
renderer.root.position.set(-5, 0, 0);
const bubbleStitches = {
    stitches: [
        { id: 1, type: "SC", x: 0, y: 0, z: 0 },
        {
            id: 2,
            type: "BOB",
            x: 10,
            y: 0,
            z: 0,
            color: "orange",
            bubbleRadius: 20
        }
    ]
};
renderer.renderBubbles(bubbleStitches);
assert.equal(renderer.root.children.length, 1);
assert.equal(renderer.root.children[0].geometry.type, "SphereGeometry");
assert.equal(renderer.root.children[0].geometry.parameters.radius, 12);
assert.equal(
    renderer.root.children[0].material.color.getHex(),
    0xf58231
);
renderer.root.updateMatrixWorld(true);
assert.ok(
    Math.abs(
        renderer.root.children[0]
            .getWorldPosition(new THREE.Vector3()).x - 5
    ) < 0.000001
);

const stitches = [
    { id: 1, x: 1, y: 0, z: 0 },
    { id: 2, x: 0, y: 0, z: 1 },
    { id: 3, x: -1, y: 0, z: 0 },
    { id: 4, x: 0, y: 0, z: -1 }
];
const byId = new Map(stitches.map(stitch => [String(stitch.id), stitch]));
const directions = renderer.getRoundDirections([
    { from: 1, to: 2 },
    { from: 2, to: 3 },
    { from: 3, to: 4 },
    { from: 4, to: 1 }
]);
const expectedTangents = [
    { id: 1, x: 0, z: 1 },
    { id: 2, x: -1, z: 0 },
    { id: 3, x: 0, z: -1 },
    { id: 4, x: 1, z: 0 }
];

for (const expected of expectedTangents) {
    const tangent = renderer.getTangent(
        byId.get(String(expected.id)),
        byId,
        directions
    );
    assert.ok(Math.abs(tangent.x - expected.x) < 0.000001);
    assert.ok(Math.abs(tangent.z - expected.z) < 0.000001);
}

console.log("Yarn renderer round direction tests passed");
