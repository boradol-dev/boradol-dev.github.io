/** ThreeJsYarnRenderer.js
 * Input: StitchGraph with stitches (or vertices) and parentEdges.
 * Requires global THREE and THREE.OrbitControls.
 */
class ThreeJsYarnRenderer {
    constructor(container, options = {}) {
        if (!container) throw new Error('Renderer container is required');
        this.container = container;
        this.options = {
            yarnRadius: 8,
            parentOffset: 1.6, // fraction of yarnRadius (tangential)
            childOffset: 0,
            radialSegments: 5,
            capSegments: 6,
            textureUrl: null, // e.g. './images/yarn.jpg'
            background: 0xcccccc,
            ...options
        };
        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(this.options.background);
        this.root = new THREE.Group();
        this.scene.add(this.root);
        const w = this.container.clientWidth || 100;
        const h = this.container.clientHeight || 100;
        this.camera = new THREE.PerspectiveCamera(60, w / h, 0.1, 10000);
        this.camera.position.set(0, 0, 500);
        this.renderer = new THREE.WebGLRenderer({ antialias: true });
        this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
        this.renderer.setSize(w, h);
        container.appendChild(this.renderer.domElement);
        this.scene.add(new THREE.AmbientLight(0xffffff, 0.7));
        const light = new THREE.DirectionalLight(0xffffff, 1.4);
        light.position.set(-100, 130, 160);
        this.scene.add(light);
        this.controls = new THREE.OrbitControls(this.camera, this.renderer.domElement);
        this.controls.enableDamping = true;
        this.materials = new Map();
        this.texture = null;
        this.disposed = false;
        this.frameId = null;
        if (this.options.textureUrl) this.loadTexture(this.options.textureUrl);
        this.resizeObserver = new ResizeObserver(() => this.onResize());
        this.resizeObserver.observe(container);
        this.animate = this.animate.bind(this);
        this.animate();
    }

    loadTexture(url) {
        const requestedUrl = url;
        this.options.textureUrl = url;
        new THREE.TextureLoader().load(url, texture => {
            if (this.disposed || this.options.textureUrl !== requestedUrl) {
                texture.dispose();
                return;
            }
            if (this.texture) this.texture.dispose();
            texture.colorSpace = THREE.SRGBColorSpace;
            texture.wrapS = THREE.RepeatWrapping;
            texture.wrapT = THREE.RepeatWrapping;
            this.texture = texture;
            for (const material of this.materials.values()) {
                material.map = texture;
                material.needsUpdate = true;
            }
        }, undefined, err => console.warn('Yarn texture load failed:', url, err));
    }

    getMaterial(colorName) {
        const key = String(colorName || 'white').toLowerCase();
        if (this.materials.has(key)) return this.materials.get(key);
        const colors = {
            red: 0xe6194b, orange: 0xf58231, yellow: 0xffe119,
            green: 0x3cb44b, blue: 0x4363d8,  skyblue: 0x42d4f4,
            steelblue: 0x509edb, cadetblue: 0x66a9b8, navy: 0x000075,
            purple: 0x911eb4, pink: 0xff69b4, brown: 0x9a6324,
            gray: 0x808080, white: 0xffffff, black: 0x111111
        };
        const color = colors[key] ?? (new THREE.Color().setStyle(key).getHex());
        const material = new THREE.MeshStandardMaterial({
            color, map: this.texture, roughness: 0.95, metalness: 0
        });
        this.materials.set(key, material);
        return material;
    }

    clear() {
        for (const item of [...this.root.children]) {
            this.root.remove(item);
            item.geometry?.dispose();
        }
        this.root.position.set(0, 0, 0);
    }

    renderBubbles(meshData) {
        if (!meshData.stitches) {
            return;
        }

        const bobStitches = meshData.stitches.filter(
            stitch => stitch.type === "BOB"
        );
        if (bobStitches.length === 0) {
            return;
        }

        const partCenter = this.getMeshCenter( meshData );
        const colorMap = {
            red: 0xe6194b,
            orange: 0xf58231,
            yellow: 0xffe119,
            green: 0x3cb44b,
            blue: 0x4363d8,
            skyblue: 0x42d4f4,
            steelblue: 0x509edb,
            cadetblue: 0x66a9b8,
            skyblue: 0x42d4f4,
            navy: 0x000075,
            purple: 0x911eb4,
            pink: 0xff69b4,
            brown: 0x9a6324,
            gray: 0x808080,
            white: 0xffffff,
            black: 0x111111
        };

        bobStitches.forEach( stitch => {
            const position = new THREE.Vector3(
                stitch.x,
                stitch.y,
                stitch.z
            );
            const normal = position.clone()
                .sub( partCenter )
                .normalize();

            if (normal.lengthSq() === 0) {
                normal.set(0, 0, 1);
            }

            const hemisphere = new THREE.SphereGeometry(
                stitch.bubbleRadius || 20,
                24,
                12,
                0,
                Math.PI * 2,
                0,
                Math.PI
            );

            const orientation = new THREE.Quaternion()
                .setFromUnitVectors(
                    new THREE.Vector3(0, 1, 0),
                    normal
                );

            const bubble = new THREE.Mesh(
                hemisphere,
                new THREE.MeshStandardMaterial({
                    color: colorMap[stitch.color] || colorMap.white,
                    roughness: 0.75,
                    metalness: 0,
                    side: THREE.DoubleSide
                })
            );

            bubble.position.copy( position );
            bubble.quaternion.copy( orientation );
            this.root.add( bubble );
        });
    }

    getMeshCenter(meshData) {
        const stitches = meshData.stitches || [];
        if (stitches.length === 0) {
            return new THREE.Vector3();
        }

        const center = new THREE.Vector3();
        stitches.forEach(stitch => {
            center.x += stitch.x;
            center.y += stitch.y;
            center.z += stitch.z;
        });

        return center.divideScalar(stitches.length);
    }

    render(meshData) {
        this.clear();
        this.renderMesh( meshData );

    }

    renderMesh(graph) {
        const stitches = graph.stitches || graph.vertices || [];
        const edges = graph.parentEdges || [];
        const byId = new Map(stitches.map(s => [String(s.id), s]));

        const roundDirections = this.getRoundDirections(
            graph.roundEdges || []
        );
        const radius = Math.max(0.001, Number(this.options.yarnRadius) || 3);
        const up = new THREE.Vector3(0, 1, 0);
        let rendered = 0;
        for (const edge of edges) {
            const parent = byId.get(String(edge.from));
            const child = byId.get(String(edge.to));
            if (!parent || !child) continue;
            const p = new THREE.Vector3(parent.x, parent.y, parent.z);
            const c = new THREE.Vector3(child.x, child.y, child.z);
            if (![...p.toArray(), ...c.toArray()].every(Number.isFinite)) continue;
            const start = p.clone();
            const tangent = this.getTangent(
                parent,
                byId,
                roundDirections
            );
            const offset = Number(this.options.parentOffset) || 0;
            start.addScaledVector(tangent, radius * offset);
            // Negative childOffset moves the visible end back toward its parent.
            const end = c.clone();
            const direction = c.clone().sub(p);
            if (direction.lengthSq() > 1e-10) {
                end.addScaledVector(direction.normalize(), radius * (Number(this.options.childOffset) || 0));
            }
            const axis = end.clone().sub(start);
            const distance = axis.length();
            if (distance < 1e-6) continue;
            const geometry = new THREE.CapsuleGeometry(
                radius,
                Math.max(0, distance - 2 * radius),
                Math.max(2, Math.floor(this.options.capSegments)),
                Math.max(3, Math.floor(this.options.radialSegments))
            );
            const yarn = new THREE.Mesh(geometry, this.getMaterial(child.color || parent.color));
            yarn.position.copy(start).add(end).multiplyScalar(0.5);
            yarn.quaternion.setFromUnitVectors(up, axis.normalize());
            this.root.add(yarn);
            rendered++;
        }


        if (rendered) {
            const bounds = new THREE.Box3().setFromObject(this.root);
            const center = bounds.getCenter(new THREE.Vector3());
            const size = bounds.getSize(new THREE.Vector3());
            this.root.position.sub(center);

            this.renderBubbles( graph );

            const maxSide = Math.max(size.x, size.y, size.z, 1);
            const vFov = THREE.MathUtils.degToRad(this.camera.fov);
            const dist = (maxSide / 2) / Math.tan(vFov / 2) * 1.7;
            this.camera.position.set(0, 0, Math.max(dist, 10));
            this.camera.far = Math.max(10000, dist * 10);
            this.camera.updateProjectionMatrix();
            this.controls.target.set(0, 0, 0);
            this.controls.update();
        }
        return rendered;
    }

    getRoundDirections(roundEdges) {
        const directions = new Map();
        for (const edge of roundEdges) {
            const a = String(edge.from), b = String(edge.to);
            if (a === b) continue;
            if (!directions.has(a)) {
                directions.set(a, {});
            }
            if (!directions.has(b)) {
                directions.set(b, {});
            }
            directions.get(a).next = b;
            directions.get(b).previous = a;
        }
        return directions;
    }

    getTangent(parent, byId, roundDirections) {
        const direction = roundDirections.get(String(parent.id)) || {};
        const p = new THREE.Vector3(parent.x, parent.y, parent.z);
        const previous = byId.get(direction.previous);
        const next = byId.get(direction.next);
        if (previous && next) {
            const a = new THREE.Vector3(
                previous.x,
                previous.y,
                previous.z
            );
            const b = new THREE.Vector3(next.x, next.y, next.z);
            const t = b.sub(a);
            if (t.lengthSq() > 1e-10) return t.normalize();
        }
        if (next) {
            const n = next;
            const t = new THREE.Vector3(n.x, n.y, n.z).sub(p);
            if (t.lengthSq() > 1e-10) return t.normalize();
        }
        if (previous) {
            const n = previous;
            const t = p.clone().sub(new THREE.Vector3(n.x, n.y, n.z));
            if (t.lengthSq() > 1e-10) return t.normalize();
        }
        // Fallback for graphs without roundEdges (cylindrical local tangent).
        const t = new THREE.Vector3(-p.z, 0, p.x);
        return t.lengthSq() > 1e-10 ? t.normalize() : new THREE.Vector3(1, 0, 0);
    }

    onResize() {
        const width = this.container.clientWidth;
        const height = this.container.clientHeight;

        // 여전히 숨겨진 상태(0)라면 업데이트 생략
        if (width === 0 || height === 0) return;

        this.camera.aspect = width / height;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(width, width);
    }

    animate() {
        if (this.disposed) return;
        this.frameId = requestAnimationFrame(this.animate);
        this.controls.update();
        this.renderer.render(this.scene, this.camera);
    }

    destroy() {
        this.disposed = true;
        if (this.frameId !== null) cancelAnimationFrame(this.frameId);
        this.resizeObserver.disconnect();
        this.clear();
        this.materials.forEach(m => m.dispose());
        this.materials.clear();
        this.texture?.dispose();
        this.controls.dispose();
        this.renderer.dispose();
        this.renderer.domElement.remove();
    }
}
window.ThreeJsYarnRenderer = ThreeJsYarnRenderer;
