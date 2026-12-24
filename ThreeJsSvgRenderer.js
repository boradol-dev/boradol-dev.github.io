class ThreeJsSvgRenderer {
    constructor(container) {
        this.container = container;
    }

    render(scene, camera) {
        const originalScene = scene;
        const width = this.container.clientWidth;
        const height = this.container.clientHeight;

        // const svgRenderer = new THREE.SVGRenderer();
        // svgRenderer.setSize(this.container.clientWidth, this.container.clientHeight);
        // this.container.appendChild(svgRenderer.domElement);
        // svgRenderer.render(scene, camera);

        // 1. 외곽선만 담을 가상의 임시 씬 생성
        const tempScene = new THREE.Scene();
        const lineMaterial = new THREE.LineBasicMaterial({ color: 0x000000 }); // 선 색상 (검정)

        // 2. 원본 씬의 모든 메쉬를 찾아 외곽선만 추출
        originalScene.updateMatrixWorld(true);
        originalScene.traverse((child) => {
            if (child.isMesh && child.geometry) {
                // 15도 이상 꺾이는 모서리만 외곽선으로 추출 (숫자를 높이면 더 단순해짐)
                const edges = new THREE.EdgesGeometry(child.geometry, 15);
                const line = new THREE.LineSegments(edges, lineMaterial);

                // 원본 오브젝트의 월드 위치, 회전, 크기 그대로 복사
                child.getWorldPosition(line.position);
                child.getWorldQuaternion(line.quaternion);
                child.getWorldScale(line.scale);

                tempScene.add(line);
            }
        });

        // 3. 임시 씬을 SVGRenderer로 렌더링
        const svgRenderer = new THREE.SVGRenderer();
        svgRenderer.setSize(width, height);
        this.container.appendChild(svgRenderer.domElement);
        svgRenderer.render(tempScene, camera);
    }
}

window.ThreeJsSvgRenderer = ThreeJsSvgRenderer;