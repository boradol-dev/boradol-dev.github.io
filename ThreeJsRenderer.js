class ThreeJsRenderer {
    constructor(container) {
        this.container = container;
        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(0x111111);

        // 1. 부모(container)의 실제 가로/세로 크기 가져오기
        const width = this.container.clientWidth || 100;
        const height = this.container.clientHeight || 100;

        this.camera = new THREE.PerspectiveCamera(
                60,
                width / height,
                1,
                10000
            );

        this.camera.position.set( 0, 0, 800 );

        this.renderer = new THREE.WebGLRenderer({ antialias: true });
        this.renderer.setSize( width, width );

        container.appendChild(
            this.renderer.domElement
        );

        this.controls = new THREE.OrbitControls(
                this.camera,
                this.renderer.domElement
            );

        this.controls.enableDamping = true;

        this.root = new THREE.Group();

        this.scene.add( this.root );

        this.animate();

        this.resizeObserver = new ResizeObserver(() => this.onResize());
        this.resizeObserver.observe(this.container);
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

    render(graph) {
        this.clear();
        const stitchMap = new Map();

        for ( const stitch of graph.stitches ) {
            stitchMap.set( stitch.id, stitch );
        }

        this.renderStitches( graph.stitches );
        this.renderRoundEdges( graph.roundEdges, stitchMap );

        this.renderParentEdges( graph.parentEdges, stitchMap );
        this.renderAttachments( graph.attachments, stitchMap );

        // 모델 중심 계산
        const box = new THREE.Box3().setFromObject( this.root );
        const center = box.getCenter( new THREE.Vector3() );

        // 회전 중심 변경
        this.controls.target.copy( center );

        this.controls.update();
    }

    renderStitches(stitches) {
        const geometry = new THREE.SphereGeometry( 3, 8, 8 );

        for ( const stitch of stitches ) {
            const material = new THREE.MeshBasicMaterial({
                    color: stitch.color || "#ffffff"
                });

            const mesh = new THREE.Mesh( geometry, material );

            mesh.position.set(
                stitch.x,
                stitch.y,
                stitch.z
            );

            mesh.userData = stitch;
            this.root.add(mesh);
        }
    }

    renderRoundEdges(
        edges,
        stitchMap
    ) {
        const material = new THREE.LineBasicMaterial({
                color: 0x444444
            });

        for ( const edge of edges ) {
            const from = stitchMap.get( edge.from );
            const to = stitchMap.get( edge.to );

            const points = [
                new THREE.Vector3(
                    from.x,
                    from.y,
                    from.z
                ),
                new THREE.Vector3(
                    to.x,
                    to.y,
                    to.z
                )
            ];

            const geometry = new THREE.BufferGeometry().setFromPoints( points );
            const line = new THREE.Line( geometry, material );

            this.root.add(line);
        }
    }

    renderParentEdges(
        edges,
        stitchMap
    ) {

        for ( const edge of edges ) {
            const from = stitchMap.get( edge.from );
            const to = stitchMap.get( edge.to );

            let color = 0x3399ff;
            if(edge.type === "DEC") {
                color = 0xff3333;
            }

            if(edge.type === "INC") {
                color = 0x2dc458;
            }

            const material = new THREE.LineBasicMaterial({
                    color: color
                });

            const points = [
                new THREE.Vector3(
                    from.x,
                    from.y,
                    from.z
                ),
                new THREE.Vector3(
                    to.x,
                    to.y,
                    to.z
                )
            ];

            const geometry = new THREE.BufferGeometry()
                    .setFromPoints(
                        points
                    );

            const line = new THREE.Line(
                    geometry,
                    material
                );

            this.root.add(line);
        }
    }

    renderAttachments(
        attachments,
        stitchMap
    ) {

        const geometry = new THREE.SphereGeometry( 6, 12, 12 );
        const material = new THREE.MeshBasicMaterial({ color: 0xffff00 });

        for ( const attach of attachments ) {
            const stitch = stitchMap.get( attach.stitchId );

            if (!stitch) {
                continue;
            }

            const marker = new THREE.Mesh( geometry, material );

            marker.position.set(
                stitch.x,
                stitch.y,
                stitch.z
            );

            this.root.add(marker);
        }
    }

    animate() {
        requestAnimationFrame( () => this.animate() );
        this.controls.update();
        this.renderer.render( this.scene, this.camera );
    }
}