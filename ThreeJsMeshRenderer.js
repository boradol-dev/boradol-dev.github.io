class ThreeJsMeshRenderer {
    constructor(container) {
        this.container = container;
        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color( 0xcccccc );

        // 1. 부모(container)의 실제 가로/세로 크기 가져오기
        const width = this.container.clientWidth;
        const height = this.container.clientHeight;

        const loader = new THREE.TextureLoader();

        // loader.load('고구마.jpg', (texture) => {
        //     // 최신 Three.js에서 원본 이미지 색상이 물빠져 보이지 않도록 색 공간 설정
        //     texture.colorSpace = THREE.SRGBColorSpace;
            
        //     this.scene.background = texture;
        // });


        this.camera = new THREE.PerspectiveCamera(
                60,
                width / width,
                1,
                10000
            );

        this.camera.position.set( 0, 0, 500 );

        this.renderer = new THREE.WebGLRenderer({ antialias: true });
        this.renderer.setSize( width, width );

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

        this.camera.aspect = width / width;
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

        // 회전 중심 변경
        //this.controls.target.copy( center );
        this.controls.target.set( 0, 0, 0 );

        this.controls.update();
    }

    

    animate() {
        requestAnimationFrame( () => this.animate() );
        this.controls.update();
        this.renderer.render( this.scene, this.camera );
    }
}

window.ThreeJsMeshRenderer = ThreeJsMeshRenderer;