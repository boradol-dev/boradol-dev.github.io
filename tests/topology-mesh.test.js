const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

global.window = global;
require("../AmiTokenizer.js");
require("../AmiParser.js");
require("../StitchGraphBuilder.js");
require("../StitchGeometryBuilder.js");
require("../TopologyMeshBuilder.js");

const dataDirectory = path.join(__dirname, "..", "data");
const patternFile = fs.readdirSync(dataDirectory).find(file => {
    if (!file.endsWith(".json")) {
        return false;
    }

    const pattern = JSON.parse(
        fs.readFileSync(path.join(dataDirectory, file), "utf8")
    );
    return pattern.content?.includes("@mount start");
});
assert.ok(patternFile, "Expected a pattern with an open chain panel");

const pattern = JSON.parse(
    fs.readFileSync(path.join(dataDirectory, patternFile), "utf8")
);
const project = new AmiParser().parse(
    new AmiTokenizer().tokenize(pattern.content)
);
const parts = project.projectParts || [project];

for (const part of parts) {
    const graph = new StitchGraphBuilder().build(part);
    new StitchGeometryBuilder().build(graph);
    new TopologyMeshBuilder().build(graph);

    const vertexIds = new Set(graph.vertices.map(vertex => vertex.id));
    const faceKeys = new Set();
    const edgeUses = new Map();

    for (const triangle of graph.triangles) {
        assert.equal(new Set(triangle).size, 3);
        assert.ok(triangle.every(id => vertexIds.has(id)));

        const faceKey = [...triangle].sort((a, b) => a - b).join(":");
        assert.ok(!faceKeys.has(faceKey), "Faces must not be duplicated");
        faceKeys.add(faceKey);

        for (let index = 0; index < triangle.length; index++) {
            const from = triangle[index];
            const to = triangle[(index + 1) % triangle.length];
            const key = [from, to].sort((a, b) => a - b).join(":");
            if (!edgeUses.has(key)) {
                edgeUses.set(key, []);
            }
            edgeUses.get(key).push([from, to]);
        }
    }

    for (const [edge, uses] of edgeUses) {
        assert.ok(uses.length <= 2, `${part.part} edge ${edge} is non-manifold`);
        if (uses.length === 2) {
            assert.deepEqual(uses[0], [...uses[1]].reverse());
        }
    }
}

console.log("Topology mesh connectivity tests passed");
