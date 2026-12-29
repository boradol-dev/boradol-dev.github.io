class ThreeJsMeshRenderer {
    constructor(container) {
        this.container = container;
        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color( 0xffffff );

        // 1. 부모(container)의 실제 가로/세로 크기 가져오기
        const width = this.container.clientWidth || 100;
        const height = this.container.clientHeight || 100;

        this.camera = new THREE.PerspectiveCamera(
                60,
                width / height,
                1,
                10000
            );

        this.camera.position.set( 0, 0, 500 );

        this.renderer = new THREE.WebGLRenderer({ antialias: true });
        this.renderer.setSize( width, width );

        // 2. OutlineEffect로 감싸기
        this.effect = new THREE.OutlineEffect(this.renderer, {
            defaultThickness: 0.003, // 외곽선 두께
            defaultColor: [0, 0, 0], // 외곽선 색상 (RGB 0~1 범위, 검은색)
            defaultAlpha: 1.0        // 투명도
        });

        container.appendChild(
            this.renderer.domElement
        );

        this.root = new THREE.Group();

        this.scene.add( this.root );

        const light = new THREE.DirectionalLight( 0xffffff, 1 );
        light.position.set( -100, 100, -100 );
        this.scene.add( light );

        const ambient = new THREE.AmbientLight( 0xffffff, 0.5 );
        this.scene.add( ambient );

        this.controls = new THREE.OrbitControls( this.camera, this.renderer.domElement );
        this.controls.enableDamping = true;

        this.animate();

        this.resizeObserver = new ResizeObserver(() => this.onResize());
        this.resizeObserver.observe(this.container);
    }

    destroy() {
        this.renderer.dispose();
        this.container.removeChild(
            this.renderer.domElement
        );
    }

    clear() {
        while ( this.root.children.length ) {
            this.root.remove( this.root.children[0] );
        }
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

    render(meshData) {
        this.clear();
        this.renderMesh( meshData );
        
    }

    renderMesh(meshData) {
        const geometry = new THREE.BufferGeometry();
        const vertexLookup = new Map();
        const positions = [];
        const colors = [];

        const COLOR_LIST = {
            red:    new THREE.Color(0xe6194b), // 빨강
            orange: new THREE.Color(0xf58231), // 주황
            yellow: new THREE.Color(0xffe119), // 노랑
            green:  new THREE.Color(0x3cb44b), // 초록
            blue:   new THREE.Color(0x4363d8), // 파랑
            navy:   new THREE.Color(0x000075), // 남색
            purple: new THREE.Color(0x911eb4), // 보라
            pink:   new THREE.Color(0xff69b4), // 분홍
            brown:  new THREE.Color(0x9a6324), // 갈색
            gray:   new THREE.Color(0x808080), // 회색
            skyblue: new THREE.Color(0x42d4f4), // 하늘색
            steelblue: new THREE.Color(0x509edb), // 강철색
            cadetblue: new THREE.Color(0x66a9b8), // 군청색
            white:  new THREE.Color(0xffffff), // 흰색
            black:  new THREE.Color(0x111111)  // 검정
        };

        meshData.vertices.forEach( ( vertex, index ) => {
                vertexLookup.set(
                    vertex.id,
                    index
                );

                positions.push(
                    vertex.x,
                    vertex.y,
                    vertex.z
                );

                const targetColor = COLOR_LIST[vertex.color] || COLOR_LIST.white;
                colors.push(targetColor.r, targetColor.g, targetColor.b);                
            }
        );

        geometry.setAttribute(
            "position",
            new THREE.Float32BufferAttribute(
                positions,
                3
            )
        );

        geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));

        const indices = [];

        for ( const face of meshData.triangles ) {
            indices.push(
                vertexLookup.get( face[0] ),
                vertexLookup.get( face[1] ),
                vertexLookup.get( face[2] )
            );
        }

        geometry.setIndex( indices );
        geometry.computeVertexNormals();

        const material = new THREE.MeshStandardMaterial({
                // color: 0xffcccc,
                vertexColors: true,
                side: THREE.DoubleSide,
                wireframe: false
            });


        const mesh = new THREE.Mesh(
                geometry,
                material
            );

        this.root.add( mesh );

        const box = new THREE.Box3().setFromObject( mesh );
        const center = box.getCenter( new THREE.Vector3() );

        mesh.position.sub( center );
        mesh.updateMatrixWorld( true );

        // 회전 중심 변경
        //this.controls.target.copy( center );
        this.controls.target.set( 0, 0, 0 );

        this.renderBubbles( meshData, center );
        this.renderDecals( mesh, meshData, center );
        this.controls.update();
    }

    renderBubbles(meshData, center) {
        if (!meshData.stitches) {
            return;
        }

        const partCenter = this.getMeshCenter( meshData );
        const colorMap = {
            red: 0xe6194b,
            orange: 0xf58231,
            yellow: 0xffe119,
            green: 0x3cb44b,
            blue: 0x4363d8,
            navy: 0x000075,
            purple: 0x911eb4,
            pink: 0xff69b4,
            brown: 0x9a6324,
            gray: 0x808080,
            skyblue: 0x42d4f4,
            steelblue: 0x509edb,
            cadetblue: 0x66a9b8,
            white: 0xffffff,
            black: 0x111111
        };

        meshData.stitches.forEach( stitch => {
            if (stitch.type !== "BOB") {
                return;
            }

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

            bubble.position.copy( position ).sub( center );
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

        stitches.forEach( stitch => {
            center.x += stitch.x;
            center.y += stitch.y;
            center.z += stitch.z;
        });

        return center.divideScalar( stitches.length );
    }

    renderDecals(mesh, meshData, center) {
        if (!meshData.attachments || typeof THREE.DecalGeometry !== "function") {
            return;
        }

        const vertexMap = new Map(
            (meshData.vertices || []).map(
                vertex => [ vertex.id, vertex ]
            )
        );

        let partCenter = new THREE.Vector3();
        let vertexCount = 0;

        (meshData.vertices || []).forEach( vertex => {
            partCenter.x += vertex.x;
            partCenter.y += vertex.y;
            partCenter.z += vertex.z;
            vertexCount++;
        });

        if (vertexCount > 0) {
            partCenter.divideScalar( vertexCount );
        }

        const textureLoader = new THREE.TextureLoader();
        const textureCache = new Map();

        meshData.attachments.forEach( attachment => {
            const match = /^(.+\.png):([^:]+)$/.exec( attachment.id );

            if (!match) {
                return;
            }

            const fileName = match[1];
            const anchorVertices = (attachment.stitchIds || [])
                .map( stitchId => vertexMap.get( stitchId ) )
                .filter( vertex => vertex );

            if (anchorVertices.length === 0) {
                return;
            }

            const anchorCenter = new THREE.Vector3();

            anchorVertices.forEach( vertex => {
                anchorCenter.x += vertex.x;
                anchorCenter.y += vertex.y;
                anchorCenter.z += vertex.z;
            });

            anchorCenter.divideScalar( anchorVertices.length );

            let normal = anchorCenter.clone().sub( partCenter ).normalize();

            if (!Number.isFinite(normal.x) || normal.lengthSq() === 0) {
                normal = new THREE.Vector3(0, 0, 1);
            }

            const projectedPosition = anchorCenter.clone().sub( center ).add(
                normal.clone().multiplyScalar( 2 )
            );

            const orientation = new THREE.Quaternion()
                .setFromUnitVectors(
                    new THREE.Vector3(0, 0, 1),
                    normal
                );
            const euler = new THREE.Euler().setFromQuaternion( orientation );

            const decalSize = new THREE.Vector3(24, 24, 8);
            const decalGeometry = new THREE.DecalGeometry(
                mesh,
                projectedPosition,
                euler,
                decalSize
            );

            let texture = textureCache.get( fileName );

            if (!texture) {
                texture = textureLoader.load(
                    `./images/${encodeURIComponent(fileName)}`
                );
                texture.colorSpace = THREE.SRGBColorSpace;
                textureCache.set( fileName, texture );
            }

            const decalMaterial = new THREE.MeshStandardMaterial({
                map: texture,
                transparent: true,
                alphaTest: 0.05,
                depthWrite: false,
                side: THREE.DoubleSide,
                polygonOffset: true,
                polygonOffsetFactor: -4
            });

            const decalMesh = new THREE.Mesh(
                decalGeometry,
                decalMaterial
            );

            this.root.add( decalMesh );
        });
    }

    animate() {
        requestAnimationFrame( () => this.animate() );
        this.controls.update();
        this.effect.render( this.scene, this.camera );
        // this.renderer.render( this.scene, this.camera );
    }
}

window.ThreeJsMeshRenderer = ThreeJsMeshRenderer;