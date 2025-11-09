class SimpleMapEditor {
    constructor(canvasId) {
        this.canvas = document.getElementById(canvasId);
        if (!this.canvas) {
            console.error('Canvas not found:', canvasId);
            this.canvas = { addEventListener: () => { } };
            return;
        }

        // NOWE WŁAŚCIWOŚCI NAWIGACJI
        this.viewport = {
            x: 0,
            y: 0,
            scale: 1.0,
            minScale: 0.1,
            maxScale: 5.0
        };

        this.mapSize = {
            width: 10000,  // 100m w centymetrach
            height: 10000  // 100m w centymetrach
        };

        this.unitScale = 100; // 1 jednostka = 1cm, 100 jednostek = 1m

        this.isPanning = false;
        this.panStart = { x: 0, y: 0 };

        this.ctx = this.canvas.getContext('2d');

        // Pozostałe właściwości...
        this.currentTool = 'rectangle';
        this.isDrawing = false;
        this.isModifying = false;
        this.startX = 0;
        this.startY = 0;
        this.elements = [];
        this.selectedElement = null;
        this.selectedPoint = null;
        this.lastMousePos = { x: 0, y: 0 };
        this.modificationHandle = null;
        this.moveStartPos = { x: 0, y: 0 };
        this.originalElementState = null;
        this.modificationStartTime = Date.now();
        this.MIN_MODIFICATION_TIME = 100;

        this.modificationTools = ['move', 'rotate', 'scale', 'edit', 'delete', 'select'];
        this.clickTools = ['rectangle', 'line', 'polyline', 'polygon', 'curve', 'circle'];

        this.setupCanvasSize();
        this.setupEvents();
        this.setupNavigationEvents();
    }
    setupCanvasSize() {
        const container = this.canvas.parentElement;
        this.canvas.width = container.clientWidth;
        this.canvas.height = container.clientHeight;

        // Przeskaluj viewport do zawartości
        this.fitToView();
    }
    fitToView() {
        if (this.elements.length === 0) {
            // Jeśli brak elementów, pokaż całą mapę
            this.viewport.x = 0;
            this.viewport.y = 0;
            this.viewport.scale = Math.min(
                this.canvas.width / this.mapSize.width,
                this.canvas.height / this.mapSize.height
            );
        } else {
            // Oblicz bounds wszystkich elementów
            const bounds = this.getElementsBounds();
            const padding = 50; // padding w pikselach

            const contentWidth = bounds.maxX - bounds.minX;
            const contentHeight = bounds.maxY - bounds.minY;

            this.viewport.scale = Math.min(
                (this.canvas.width - padding * 2) / contentWidth,
                (this.canvas.height - padding * 2) / contentHeight
            );

            this.viewport.x = bounds.minX - (this.canvas.width / this.viewport.scale - contentWidth) / 2;
            this.viewport.y = bounds.minY - (this.canvas.height / this.viewport.scale - contentHeight) / 2;
        }

        this.updateScaleDisplay();
        this.redrawCanvas();
    }

    // NOWA METODA - bounds wszystkich elementów
    getElementsBounds() {
        if (this.elements.length === 0) {
            return { minX: 0, maxX: 1000, minY: 0, maxY: 1000 };
        }

        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;

        this.elements.forEach(element => {
            const bounds = this.getElementBounds(element);
            minX = Math.min(minX, bounds.minX);
            maxX = Math.max(maxX, bounds.maxX);
            minY = Math.min(minY, bounds.minY);
            maxY = Math.max(maxY, bounds.maxY);
        });

        return { minX, maxX, minY, maxY };
    }
    // Globalne → ekranowe
    globalToScreen(globalX, globalY) {
        return {
            x: (globalX - this.viewport.x) * this.viewport.scale,
            y: (globalY - this.viewport.y) * this.viewport.scale
        };
    }

    // Ekranowe → globalne
    screenToGlobal(screenX, screenY) {
        return {
            x: screenX / this.viewport.scale + this.viewport.x,
            y: screenY / this.viewport.scale + this.viewport.y
        };
    }
    setupEvents() {
        if (!this.canvas || !this.canvas.addEventListener) return;
        this.canvas.addEventListener('mousedown', (e) => this.handleMouseDown(e));
        this.canvas.addEventListener('mousemove', (e) => this.handleMouseMove(e));
        this.canvas.addEventListener('mouseup', (e) => this.handleMouseUp(e));
        this.canvas.addEventListener('dblclick', (e) => this.handleDoubleClick(e));
        this.canvas.addEventListener('mouseleave', (e) => this.handleMouseLeave(e));
    }
    handleMouseDown(e) {
        e.preventDefault();
        const pos = this.getMousePos(e);
        if (this.modificationTools.includes(this.currentTool)) {
            this.handleModificationMouseDown(pos);
        } else if (this.clickTools.includes(this.currentTool)) {
            this.handleDrawingMouseDown(pos);
        }
    }
    handleModificationMouseDown(pos) {
        if (this.currentTool === 'delete') {
            this.handleDeleteClick(pos);
            return;
        }
        if (this.selectedElement) {
            const handle = this.findModificationHandle(pos, this.selectedElement);
            if (handle) {
                if (handle.type === 'point') {
                    this.selectedPoint = handle;
                }
                this.startModification(handle, pos);
                return;
            }
        }
        const newSelection = this.findElementAtPos(pos, true);
        if (newSelection !== this.selectedElement) {
            this.selectedElement = newSelection;
            if (this.selectedElement && this.selectedElement.rotationCenter) {
                delete this.selectedElement.rotationCenter;
            }
        }
        if (this.selectedElement && (this.currentTool === 'move' || this.currentTool === 'rotate')) {
            const handle = this.findModificationHandle(pos, this.selectedElement);
            if (handle) {
                this.startModification(handle, pos);
            }
        }
        this.redrawCanvas();
    }
    handleDrawingMouseDown(pos) {
        switch (this.currentTool) {
            case 'rectangle':
                this.handleRectangleClick(pos);
                break;
            case 'line':
                this.handleLineClick(pos);
                break;
            case 'polyline':
                this.handlePolylineClick(pos);
                break;
            case 'polygon':
                this.handlePolygonClick(pos);
                break;
            case 'curve':
                this.handleCurveClick(pos);
                break;
            case 'circle':
                this.handleCircleClick(pos);
                break;
        }
    }
    handleMouseMove(e) {
        e.preventDefault();
        const pos = this.getMousePos(e);
        this.lastMousePos = pos;

        // Aktualizuj wyświetlanie współrzędnych
        this.updateCoordinatesDisplay();

        // Panowanie
        if (this.isPanning) {
            const deltaX = e.clientX - this.panStart.x;
            const deltaY = e.clientY - this.panStart.y;

            this.viewport.x -= deltaX / this.viewport.scale;
            this.viewport.y -= deltaY / this.viewport.scale;

            this.panStart.x = e.clientX;
            this.panStart.y = e.clientY;

            this.redrawCanvas();
            return;
        }

        // Aktualizuj kursor
        this.updateCursor(pos);

        // Modyfikacje
        if (this.isModifying && this.isDrawing && this.modificationHandle && this.selectedElement) {
            this.handleModificationMove(pos);
        }

        this.redrawCanvas();
    }
    handleModificationMove(pos) {
        const handle = this.modificationHandle;
        switch (handle.type) {
            case 'move':
                this.handleMove(pos);
                break;
            case 'rotate':
                this.handleRotate(pos);
                break;
            case 'scale':
                this.handleScale(pos);
                break;
            case 'rotateCenter':
                this.handleRotateCenterMove(pos);
                break;
            case 'point':
                this.handlePointEdit(pos);
                break;
        }
        this.redrawCanvas();
    }
    handleRotateCenterMove(pos) {
        const deltaX = pos.x - this.moveStartPos.x;
        const deltaY = pos.y - this.moveStartPos.y;
        const originalCenter = this.originalElementState.modificationHandle.center;
        this.modificationHandle.center.x = originalCenter.x + deltaX;
        this.modificationHandle.center.y = originalCenter.y + deltaY;
        this.selectedElement.rotationCenter = {
            x: this.modificationHandle.center.x,
            y: this.modificationHandle.center.y
        };
    }
    handleMouseUp(e) {
        e.preventDefault();
        if (this.isPanning) {
            this.isPanning = false;
            this.canvas.style.cursor = 'default';
            return;
        }
        this.isDrawing = false;
        this.isModifying = false;
        this.modificationHandle = null;
        this.selectedPoint = null;
        this.originalElementState = null;
        this.redrawCanvas();
    }
    handleMouseLeave(e) {
        this.isDrawing = false;
        this.isModifying = false;
        this.modificationHandle = null;
        this.selectedPoint = null;
    }
    handleDoubleClick(e) {
        const pos = this.getMousePos(e);
        if (this.currentTool === 'polyline' && this.currentElement && this.currentElement.type === 'polyline') {
            if (this.currentElement.points.length >= 2) {
                const points = this.currentElement.points;
                const lastPoint = points[points.length - 1];
                const secondLastPoint = points[points.length - 2];
                if (points.length > 2 &&
                    Math.abs(lastPoint.x - secondLastPoint.x) < 5 &&
                    Math.abs(lastPoint.y - secondLastPoint.y) < 5) {
                    points.pop();
                }
                this.elements.push(this.currentElement);
                this.currentElement = null;
                this.redrawCanvas();
            }
        }
        if (this.currentTool === 'polygon' && this.currentElement && this.currentElement.type === 'polygon') {
            if (this.currentElement.points.length >= 3) {
                const points = this.currentElement.points;
                const lastPoint = points[points.length - 1];
                const secondLastPoint = points[points.length - 2];
                if (points.length > 2 &&
                    Math.abs(lastPoint.x - secondLastPoint.x) < 5 &&
                    Math.abs(lastPoint.y - secondLastPoint.y) < 5) {
                    points.pop();
                }
                this.currentElement.closed = true;
                this.elements.push(this.currentElement);
                this.currentElement = null;
                this.redrawCanvas();
            }
        } else if (this.clickTools.includes(this.currentTool) && this.currentElement) {
            this.currentElement = null;
            this.redrawCanvas();
        }
    }
    handleRectangleClick(pos) {
        if (!this.currentElement || this.currentElement.type !== 'rectangle') {
            this.currentElement = {
                type: 'rectangle',
                points: [pos],
                stroke: '#63b3ed',
                fill: 'rgba(99, 179, 237, 0.2)',
                currentStage: 0,
                isRotated: false
            };
        } else {
            this.currentElement.points.push(pos);
            this.currentElement.currentStage = 1;
            const p1 = this.currentElement.points[0];
            const p2 = this.currentElement.points[1];
            this.currentElement.points = [
                { x: Math.min(p1.x, p2.x), y: Math.min(p1.y, p2.y) },
                { x: Math.max(p1.x, p2.x), y: Math.min(p1.y, p2.y) },
                { x: Math.max(p1.x, p2.x), y: Math.max(p1.y, p2.y) },
                { x: Math.min(p1.x, p2.x), y: Math.max(p1.y, p2.y) }
            ];
            this.currentElement.x = Math.min(p1.x, p2.x);
            this.currentElement.y = Math.min(p1.y, p2.y);
            this.currentElement.width = Math.abs(p2.x - p1.x);
            this.currentElement.height = Math.abs(p2.y - p1.y);
            this.elements.push(this.currentElement);
            this.currentElement = null;
        }
        this.redrawCanvas();
    }
    handleLineClick(pos) {
        if (!this.currentElement || this.currentElement.type !== 'line') {
            this.currentElement = {
                type: 'line',
                points: [pos],
                stroke: '#48bb78',
                currentStage: 0
            };
        } else {
            this.currentElement.points.push(pos);
            this.currentElement.currentStage = 1;
            const p1 = this.currentElement.points[0];
            const p2 = this.currentElement.points[1];
            this.currentElement.x = p1.x;
            this.currentElement.y = p1.y;
            this.currentElement.width = p2.x - p1.x;
            this.currentElement.height = p2.y - p1.y;
            this.elements.push(this.currentElement);
            this.currentElement = null;
        }
        this.redrawCanvas();
    }
    handleCircleClick(pos) {
        if (!this.currentElement || this.currentElement.type !== 'circle') {
            this.currentElement = {
                type: 'circle',
                points: [pos],
                stroke: '#9f7aea',
                fill: 'rgba(159, 122, 234, 0.2)',
                currentStage: 0
            };
        } else {
            this.currentElement.points.push(pos);
            this.currentElement.currentStage = 1;
            const center = this.currentElement.points[0];
            const radiusPoint = this.currentElement.points[1];
            this.currentElement.cx = center.x;
            this.currentElement.cy = center.y;
            this.currentElement.r = Math.sqrt(
                Math.pow(radiusPoint.x - center.x, 2) +
                Math.pow(radiusPoint.y - center.y, 2)
            );
            this.elements.push(this.currentElement);
            this.currentElement = null;
        }
        this.redrawCanvas();
    }
    handleCurveClick(pos) {
        if (!this.currentElement || this.currentElement.type !== 'curve') {
            this.currentElement = {
                type: 'curve',
                points: [pos],
                stroke: '#ed8936',
                currentStage: 0
            };
        } else {
            if (this.currentElement.currentStage === 0) {
                this.currentElement.points.push(pos);
                this.currentElement.currentStage = 1;
            } else if (this.currentElement.currentStage === 1) {
                this.currentElement.points.push(pos);
                this.currentElement.currentStage = 2;
                this.elements.push(this.currentElement);
                this.currentElement = null;
            }
        }
        this.redrawCanvas();
    }
    handlePolygonClick(pos) {
        if (!this.currentElement || this.currentElement.type !== 'polygon') {
            this.currentElement = {
                type: 'polygon',
                points: [pos],
                stroke: '#f56565',
                fill: 'rgba(245, 101, 101, 0.2)',
                closed: false
            };
        } else {
            const lastPoint = this.currentElement.points[this.currentElement.points.length - 1];
            const distance = Math.sqrt(Math.pow(pos.x - lastPoint.x, 2) + Math.pow(pos.y - lastPoint.y, 2));
            if (distance > 10) {
                this.currentElement.points.push(pos);
            }
        }
        this.redrawCanvas();
    }
    handlePolylineClick(pos) {
        if (!this.currentElement || this.currentElement.type !== 'polyline') {
            this.currentElement = {
                type: 'polyline',
                points: [pos],
                stroke: '#d69e2e',
                currentStage: 0
            };
        } else {
            const lastPoint = this.currentElement.points[this.currentElement.points.length - 1];
            const distance = Math.sqrt(Math.pow(pos.x - lastPoint.x, 2) + Math.pow(pos.y - lastPoint.y, 2));
            if (distance > 10) {
                this.currentElement.points.push(pos);
            }
        }
        this.redrawCanvas();
    }
    findModificationHandle(pos, element, threshold = 12) {
        let handle = null;
        switch (this.currentTool) {
            case 'move':
                handle = this.findMoveHandle(pos, element, threshold);
                break;
            case 'rotate':
                handle = this.findRotationCenterHandle(pos, element, threshold);
                if (!handle) {
                    handle = this.findRotateHandle(pos, element, threshold);
                }
                break;
            case 'scale':
                handle = this.findScaleHandle(pos, element, threshold);
                break;
            case 'edit':
                handle = this.findPointAtPos(pos, element, threshold);
                if (handle) {
                    handle.type = 'point';
                }
                break;
            case 'delete':
                break;
        }
        return handle;
    }
    findRotationCenterHandle(pos, element, threshold = 8) {
        const center = element.rotationCenter || this.getElementCenter(element);
        const dist = Math.sqrt(Math.pow(pos.x - center.x, 2) + Math.pow(pos.y - center.y, 2));
        if (dist < threshold) {
            return { type: 'rotateCenter', center: center };
        }
        return null;
    }
    findMoveHandle(pos, element, threshold = 1000) {
        if (this.isPointInElement(pos, element, 20)) {
            const center = element.rotationCenter || this.getElementCenter(element);
            return { type: 'move', center, startPos: pos };
        }
        return null;
    }
    findRotateHandle(pos, element, threshold = 50) {
        const center = element.rotationCenter || this.getElementCenter(element);
        if (this.isPointInElement(pos, element, threshold)) {
            return {
                type: 'rotate',
                center: center,
                startAngle: Math.atan2(pos.y - center.y, pos.x - center.x),
                elementBounds: this.getElementBounds(element)
            };
        }
        return null;
    }
    findPointAtPos(pos, element, threshold = 15) {
        if (!element.points) {
            return null;
        }
        let closestPoint = null;
        let closestDistance = Infinity;
        for (let i = 0; i < element.points.length; i++) {
            const point = element.points[i];
            const dist = Math.sqrt(Math.pow(point.x - pos.x, 2) + Math.pow(point.y - pos.y, 2));
            if (dist < threshold && dist < closestDistance) {
                closestDistance = dist;
                closestPoint = { point, index: i };
            }
        }
        if (closestPoint) {
        }
        return closestPoint;
    }
    findScaleHandle(pos, element, threshold = 15) {
        const bounds = this.getElementBounds(element);
        const center = this.getElementCenter(element);
        let corners;
        if (element.type === 'rectangle' && element.points) {
            corners = [
                { x: element.points[0].x, y: element.points[0].y, type: 'scale', cornerIndex: 0 },
                { x: element.points[1].x, y: element.points[1].y, type: 'scale', cornerIndex: 1 },
                { x: element.points[2].x, y: element.points[2].y, type: 'scale', cornerIndex: 2 },
                { x: element.points[3].x, y: element.points[3].y, type: 'scale', cornerIndex: 3 }
            ];
        } else {
            corners = [
                { x: bounds.minX, y: bounds.minY, type: 'scale', cornerIndex: 0 },
                { x: bounds.maxX, y: bounds.minY, type: 'scale', cornerIndex: 1 },
                { x: bounds.maxX, y: bounds.maxY, type: 'scale', cornerIndex: 2 },
                { x: bounds.minX, y: bounds.maxY, type: 'scale', cornerIndex: 3 }
            ];
        }
        for (let corner of corners) {
            const dist = Math.sqrt(Math.pow(pos.x - corner.x, 2) + Math.pow(pos.y - corner.y, 2));
            if (dist < threshold) {
                return {
                    ...corner,
                    center: center,
                    originalBounds: bounds
                };
            }
        }
        return null;
    }
    handleScale(pos) {
        if (this.selectedElement.type === 'rectangle') {
            const center = this.selectedElement.rotationCenter || this.getElementCenter(this.selectedElement);
            this.handleRotatedRectangleEdit(pos, this.modificationHandle.cornerIndex, center);
        } else {
            this.handleSimpleScale(pos, this.modificationHandle, this.modificationHandle.center);
        }
        this.updateElementProperties(this.selectedElement);
    }
    handleSimpleScale(pos, handle, center) {
        const originalBounds = handle.originalBounds;
        let scaleX = 1;
        let scaleY = 1;
        switch (handle.cornerIndex) {
            case 0:
                scaleX = (center.x - pos.x) / (center.x - originalBounds.minX);
                scaleY = (center.y - pos.y) / (center.y - originalBounds.minY);
                break;
            case 1:
                scaleX = (pos.x - center.x) / (originalBounds.maxX - center.x);
                scaleY = (center.y - pos.y) / (center.y - originalBounds.minY);
                break;
            case 2:
                scaleX = (pos.x - center.x) / (originalBounds.maxX - center.x);
                scaleY = (pos.y - center.y) / (originalBounds.maxY - center.y);
                break;
            case 3:
                scaleX = (center.x - pos.x) / (center.x - originalBounds.minX);
                scaleY = (pos.y - center.y) / (originalBounds.maxY - center.y);
                break;
        }
        scaleX = Math.max(0.1, scaleX);
        scaleY = Math.max(0.1, scaleY);
        if (this.selectedElement.points) {
            this.selectedElement.points.forEach((point, index) => {
                const originalPoint = this.originalElementState.points[index];
                const dx = originalPoint.x - center.x;
                const dy = originalPoint.y - center.y;
                point.x = center.x + dx * scaleX;
                point.y = center.y + dy * scaleY;
            });
        }
    }
    handleRotatedRectangleScale(pos, handle, center) {
        const points = this.selectedElement.points;
        const vectorX = points[0].x - center.x;
        const vectorY = points[0].y - center.y;
        const angle = Math.atan2(vectorY, vectorX);
        const localPos = this.globalToLocal(pos, center, angle);
        const originalWidth = this.originalElementState.width ||
            Math.sqrt(Math.pow(points[0].x - points[1].x, 2) + Math.pow(points[0].y - points[1].y, 2));
        const originalHeight = this.originalElementState.height ||
            Math.sqrt(Math.pow(points[1].x - points[2].x, 2) + Math.pow(points[1].y - points[2].y, 2));
        let scaleX = 1;
        let scaleY = 1;
        switch (handle.corner) {
            case 'top-left':
                scaleX = Math.abs(localPos.x) / (originalWidth / 2);
                scaleY = Math.abs(localPos.y) / (originalHeight / 2);
                break;
            case 'top-right':
                scaleX = Math.abs(localPos.x) / (originalWidth / 2);
                scaleY = Math.abs(localPos.y) / (originalHeight / 2);
                break;
            case 'bottom-right':
                scaleX = Math.abs(localPos.x) / (originalWidth / 2);
                scaleY = Math.abs(localPos.y) / (originalHeight / 2);
                break;
            case 'bottom-left':
                scaleX = Math.abs(localPos.x) / (originalWidth / 2);
                scaleY = Math.abs(localPos.y) / (originalHeight / 2);
                break;
        }
        scaleX = Math.max(0.1, scaleX);
        scaleY = Math.max(0.1, scaleY);
    }
    globalToLocal(point, center, angle) {
        const dx = point.x - center.x;
        const dy = point.y - center.y;
        const localX = dx * Math.cos(-angle) - dy * Math.sin(-angle);
        const localY = dx * Math.sin(-angle) + dy * Math.cos(-angle);
        return { x: localX, y: localY };
    }
    localToGlobal(point, center, angle) {
        const globalX = center.x + point.x * Math.cos(angle) - point.y * Math.sin(angle);
        const globalY = center.y + point.x * Math.sin(angle) + point.y * Math.cos(angle);
        return { x: globalX, y: globalY };
    }
    startModification(handle, pos) {
        if (!handle) return;
        this.modificationHandle = handle;
        this.isDrawing = true;
        this.isModifying = true;
        this.moveStartPos = pos;
        this.modificationStartTime = Date.now();
        if (this.selectedElement.type === 'rectangle') {
            if (!this.selectedElement.originalWidth) {
                this.selectedElement.originalWidth = this.selectedElement.width;
                this.selectedElement.originalHeight = this.selectedElement.height;
            }
            if (!this.selectedElement.points || this.selectedElement.points.length !== 4) {
                this.selectedElement.points = [
                    { x: this.selectedElement.x, y: this.selectedElement.y },
                    { x: this.selectedElement.x + this.selectedElement.width, y: this.selectedElement.y },
                    { x: this.selectedElement.x + this.selectedElement.width, y: this.selectedElement.y + this.selectedElement.height },
                    { x: this.selectedElement.x, y: this.selectedElement.y + this.selectedElement.height }
                ];
            }
        }
        if (handle.type === 'rotate' || handle.type === 'rotateCenter') {
            if (!this.selectedElement.rotationCenter) {
                this.selectedElement.rotationCenter = this.getElementCenter(this.selectedElement);
            }
            handle.center = this.selectedElement.rotationCenter;
        }
        this.originalElementState = {
            ...JSON.parse(JSON.stringify(this.selectedElement)),
            modificationHandle: JSON.parse(JSON.stringify(handle))
        };
    }
    handleMove(pos) {
        const deltaX = pos.x - this.moveStartPos.x;
        const deltaY = pos.y - this.moveStartPos.y;
        if (this.selectedElement.points) {
            this.selectedElement.points.forEach((point, index) => {
                const originalPoint = this.originalElementState.points[index];
                point.x = originalPoint.x + deltaX;
                point.y = originalPoint.y + deltaY;
            });
        }
        if (this.selectedElement.rotationCenter) {
            const originalCenter = this.originalElementState.rotationCenter;
            this.selectedElement.rotationCenter.x = originalCenter.x + deltaX;
            this.selectedElement.rotationCenter.y = originalCenter.y + deltaY;
        }
        this.updateElementProperties(this.selectedElement);
    }
    handleRotate(pos) {
        const center = this.modificationHandle.center;
        const startAngle = this.modificationHandle.startAngle;
        const currentAngle = Math.atan2(pos.y - center.y, pos.x - center.x);
        const angleDelta = currentAngle - startAngle;
        if (this.selectedElement.points) {
            this.selectedElement.points.forEach((point, index) => {
                const originalPoint = this.originalElementState.points[index];
                const dx = originalPoint.x - center.x;
                const dy = originalPoint.y - center.y;
                const distance = Math.sqrt(dx * dx + dy * dy);
                const originalAngle = Math.atan2(dy, dx);
                const newAngle = originalAngle + angleDelta;
                point.x = center.x + distance * Math.cos(newAngle);
                point.y = center.y + distance * Math.sin(newAngle);
            });
            if (this.selectedElement.type === 'rectangle') {
                this.selectedElement.isRotated = true;
            }
        }
        if (this.selectedElement.type !== 'rectangle' || !this.selectedElement.isRotated) {
            this.updateElementProperties(this.selectedElement);
        }
    }
    handlePointEdit(pos) {
        const pointToEdit = this.selectedPoint || this.modificationHandle;
        if (pointToEdit && pointToEdit.point) {
            const originalIndex = pointToEdit.index;
            if (this.selectedElement.type === 'rectangle' && this.selectedElement.points.length === 4) {
                this.handleRectanglePointEdit(pos, originalIndex);
            } else {
                pointToEdit.point.x = pos.x;
                pointToEdit.point.y = pos.y;
            }
            this.updateElementProperties(this.selectedElement);
        }
    }
    handleRectanglePointEdit(pos, movedIndex) {
        const points = this.selectedElement.points;
        const center = this.getElementCenter(this.selectedElement);
        if (this.selectedElement.isRotated) {
            this.handleRotatedRectangleEdit(pos, movedIndex, center);
        } else {
            this.handleSimpleRectangleEdit(pos, movedIndex);
        }
    }
    handleSimpleRectangleEdit(pos, movedIndex) {
        const points = this.selectedElement.points;
        points[movedIndex].x = pos.x;
        points[movedIndex].y = pos.y;
        switch (movedIndex) {
            case 0:
                points[1].y = pos.y;
                points[3].x = pos.x;
                break;
            case 1:
                points[0].y = pos.y;
                points[2].x = pos.x;
                break;
            case 2:
                points[3].y = pos.y;
                points[1].x = pos.x;
                break;
            case 3:
                points[2].y = pos.y;
                points[0].x = pos.x;
                break;
        }
    }
    handleDeleteClick(pos) {
        const element = this.findElementAtPos(pos);
        if (element) {
            const index = this.elements.indexOf(element);
            if (index > -1) {
                this.elements.splice(index, 1);
                this.selectedElement = null;
                this.redrawCanvas();
            }
        }
    }
    handleRotatedRectangleEdit(pos, movedIndex, center) {
        const points = this.selectedElement.points;
        const vectorX = points[1].x - points[0].x;
        const vectorY = points[1].y - points[0].y;
        const angle = Math.atan2(vectorY, vectorX);
        const localPos = this.globalToLocal(pos, center, angle);
        const newWidth = Math.max(10, Math.abs(localPos.x) * 2);
        const newHeight = Math.max(10, Math.abs(localPos.y) * 2);
        const localCorners = [
            { x: -newWidth / 2, y: -newHeight / 2 },
            { x: newWidth / 2, y: -newHeight / 2 },
            { x: newWidth / 2, y: newHeight / 2 },
            { x: -newWidth / 2, y: newHeight / 2 }
        ];
        for (let i = 0; i < 4; i++) {
            const globalPoint = this.localToGlobal(localCorners[i], center, angle);
            points[i].x = globalPoint.x;
            points[i].y = globalPoint.y;
        }
    }
    redrawCanvas() {
        if (!this.ctx) return;

        // Zapisz stan kontekstu
        this.ctx.save();

        // Wyczyść canvas
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

        // Zastosuj transformację viewport
        this.ctx.scale(this.viewport.scale, this.viewport.scale);
        this.ctx.translate(-this.viewport.x, -this.viewport.y);

        // Narysuj siatkę (opcjonalnie)
        this.drawGrid();

        // Narysuj wszystkie istniejące elementy
        this.drawExistingElements();

        // Narysuj aktualnie rysowany element
        if (this.currentElement) {
            this.drawElement(this.currentElement, true);
        }

        // Narysuj podgląd
        this.drawPreview();

        // Przywróć stan kontekstu
        this.ctx.restore();

        // Narysuj overlay (skala, współrzędne itp.)
        this.drawOverlay();
    }

    // NOWA METODA - rysuj siatkę
    drawGrid() {
        const gridSize = 100; // 1m w centymetrach
        const minorGridSize = 25; // 25cm

        this.ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
        this.ctx.lineWidth = 1 / this.viewport.scale;

        // Oblicz widoczny obszar
        const visibleLeft = this.viewport.x;
        const visibleRight = this.viewport.x + this.canvas.width / this.viewport.scale;
        const visibleTop = this.viewport.y;
        const visibleBottom = this.viewport.y + this.canvas.height / this.viewport.scale;

        // Rysuj siatkę pomocniczą (25cm)
        this.ctx.setLineDash([2, 2]);
        for (let x = Math.floor(visibleLeft / minorGridSize) * minorGridSize; x <= visibleRight; x += minorGridSize) {
            this.ctx.beginPath();
            this.ctx.moveTo(x, visibleTop);
            this.ctx.lineTo(x, visibleBottom);
            this.ctx.stroke();
        }
        for (let y = Math.floor(visibleTop / minorGridSize) * minorGridSize; y <= visibleBottom; y += minorGridSize) {
            this.ctx.beginPath();
            this.ctx.moveTo(visibleLeft, y);
            this.ctx.lineTo(visibleRight, y);
            this.ctx.stroke();
        }

        // Rysuj główną siatkę (1m)
        this.ctx.setLineDash([]);
        this.ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
        for (let x = Math.floor(visibleLeft / gridSize) * gridSize; x <= visibleRight; x += gridSize) {
            this.ctx.beginPath();
            this.ctx.moveTo(x, visibleTop);
            this.ctx.lineTo(x, visibleBottom);
            this.ctx.stroke();
        }
        for (let y = Math.floor(visibleTop / gridSize) * gridSize; y <= visibleBottom; y += gridSize) {
            this.ctx.beginPath();
            this.ctx.moveTo(visibleLeft, y);
            this.ctx.lineTo(visibleRight, y);
            this.ctx.stroke();
        }
    }
    // NOWA METODA - eventy nawigacji
    setupNavigationEvents() {
        // Zoom in/out
        document.getElementById('btn-zoom-in').addEventListener('click', () => {
            this.zoom(1.2);
        });

        document.getElementById('btn-zoom-out').addEventListener('click', () => {
            this.zoom(0.8);
        });

        document.getElementById('btn-reset-view').addEventListener('click', () => {
            this.fitToView();
        });

        // Zoom kółkiem myszy
        this.canvas.addEventListener('wheel', (e) => {
            e.preventDefault();
            const zoomFactor = e.deltaY > 0 ? 0.9 : 1.1;
            this.zoom(zoomFactor, e.clientX, e.clientY);
        });

        // Panowanie prawym przyciskiem myszy
        this.canvas.addEventListener('mousedown', (e) => {
            if (e.button === 2) { // prawy przycisk
                e.preventDefault();
                this.startPanning(e);
            }
        });

        // Blokuj menu kontekstowe
        this.canvas.addEventListener('contextmenu', (e) => {
            e.preventDefault();
        });
    }

    // NOWA METODA - zoom
    zoom(factor, centerX = this.canvas.width / 2, centerY = this.canvas.height / 2) {
        const oldScale = this.viewport.scale;
        this.viewport.scale *= factor;
        this.viewport.scale = Math.max(this.viewport.minScale, Math.min(this.viewport.maxScale, this.viewport.scale));

        // Skoryguj pozycję żeby zoom był względem kursora
        const globalCenter = this.screenToGlobal(centerX, centerY);
        this.viewport.x = globalCenter.x - (centerX / this.viewport.scale);
        this.viewport.y = globalCenter.y - (centerY / this.viewport.scale);

        this.updateScaleDisplay();
        this.redrawCanvas();
    }
    // NOWA METODA - aktualizuj wyświetlanie skali
    updateScaleDisplay() {
        const display = document.getElementById('scale-display');
        if (display) {
            display.textContent = `Skala: ${(this.viewport.scale * 100).toFixed(0)}%`;
        }
    }

    // NOWA METODA - aktualizuj wyświetlanie współrzędnych
    updateCoordinatesDisplay() {
        const display = document.getElementById('coordinates-display');
        if (display) {
            display.textContent = `X: ${this.lastMousePos.x.toFixed(0)}cm, Y: ${this.lastMousePos.y.toFixed(0)}cm`;
        }
    }
    // NOWA METODA - rozpocznij panowanie
    startPanning(e) {
        this.isPanning = true;
        this.panStart.x = e.clientX;
        this.panStart.y = e.clientY;
        this.canvas.style.cursor = 'grabbing';
    }
    // NOWA METODA - rysuj overlay (skala, współrzędne)
    drawOverlay() {
        this.ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
        this.ctx.fillRect(10, 10, 200, 60);

        this.ctx.fillStyle = 'white';
        this.ctx.font = '12px Arial';
        this.ctx.fillText(`Skala: ${(this.viewport.scale * 100).toFixed(0)}%`, 20, 30);
        this.ctx.fillText(`X: ${this.lastMousePos.x.toFixed(1)} cm`, 20, 50);
        this.ctx.fillText(`Y: ${this.lastMousePos.y.toFixed(1)} cm`, 20, 70);
    }
    drawExistingElements() {
        this.elements.forEach(element => {
            this.drawElement(element, false);
        });
        if (this.selectedElement) {
            this.drawElement(this.selectedElement, true);
        }
    }
    drawElement(element, isSelected = false) {
        this.ctx.strokeStyle = isSelected ? '#f56565' : (element.stroke || '#48bb78');
        this.ctx.lineWidth = isSelected ? 3 : 2;
        this.ctx.fillStyle = element.fill || 'rgba(72, 187, 120, 0.1)';
        switch (element.type) {
            case 'rectangle':
                if (element.points && element.points.length === 4) {
                    this.drawRectangleFromPoints(element);
                } else {
                    this.ctx.fillRect(element.x, element.y, element.width, element.height);
                    this.ctx.strokeRect(element.x, element.y, element.width, element.height);
                }
                break;
            case 'line':
                this.ctx.beginPath();
                this.ctx.moveTo(element.x, element.y);
                this.ctx.lineTo(element.x + element.width, element.y + element.height);
                this.ctx.stroke();
                break;
            case 'polyline':
                this.drawPolyline(element, isSelected);
                break;
            case 'circle':
                this.ctx.beginPath();
                this.ctx.arc(element.cx, element.cy, element.r, 0, Math.PI * 2);
                this.ctx.fill();
                this.ctx.stroke();
                break;
            case 'curve':
                this.drawCurve(element, isSelected);
                break;
            case 'polygon':
                this.drawPolygon(element, isSelected);
                break;
        }
        if (isSelected && this.modificationTools.includes(this.currentTool)) {
            this.drawModificationHandles(element);
        }
    }
    drawRectangleFromPoints(rectangle) {
        if (!rectangle.points || rectangle.points.length !== 4) return;
        this.ctx.beginPath();
        this.ctx.moveTo(rectangle.points[0].x, rectangle.points[0].y);
        for (let i = 1; i <= 4; i++) {
            const point = rectangle.points[i % 4];
            this.ctx.lineTo(point.x, point.y);
        }
        this.ctx.closePath();
        this.ctx.fill();
        this.ctx.stroke();
    }
    drawPreview() {
        if (!this.currentElement) return;
        this.ctx.strokeStyle = '#63b3ed';
        this.ctx.lineWidth = 1;
        this.ctx.setLineDash([3, 3]);
        switch (this.currentElement.type) {
            case 'polygon':
                this.drawPolygonPreview();
                break;
            case 'curve':
                this.drawCurvePreview();
                break;
            case 'rectangle':
                this.drawRectanglePreview();
                break;
            case 'line':
                this.drawLinePreview();
                break;
            case 'circle':
                this.drawCirclePreview();
                break;
            case 'polyline':
                this.drawPolylinePreview();
                break;
        }
        this.ctx.setLineDash([]);
    }
    drawRectanglePreview() {
        const rect = this.currentElement;
        if (rect.points.length === 0) return;
        const p1 = rect.points[0];
        const p2 = this.lastMousePos;
        const x = Math.min(p1.x, p2.x);
        const y = Math.min(p1.y, p2.y);
        const width = Math.abs(p2.x - p1.x);
        const height = Math.abs(p2.y - p1.y);
        this.ctx.fillRect(x, y, width, height);
        this.ctx.strokeRect(x, y, width, height);
    }
    drawLinePreview() {
        const line = this.currentElement;
        if (line.points.length === 0) return;
        this.ctx.beginPath();
        this.ctx.moveTo(line.points[0].x, line.points[0].y);
        this.ctx.lineTo(this.lastMousePos.x, this.lastMousePos.y);
        this.ctx.stroke();
    }
    drawCirclePreview() {
        const circle = this.currentElement;
        if (circle.points.length === 0) return;
        const center = circle.points[0];
        const radius = Math.sqrt(
            Math.pow(this.lastMousePos.x - center.x, 2) +
            Math.pow(this.lastMousePos.y - center.y, 2)
        );
        this.ctx.beginPath();
        this.ctx.arc(center.x, center.y, radius, 0, Math.PI * 2);
        this.ctx.fill();
        this.ctx.stroke();
    }
    drawCurvePreview() {
        const curve = this.currentElement;
        if (curve.points.length === 0) return;
        this.ctx.beginPath();
        this.ctx.moveTo(curve.points[0].x, curve.points[0].y);
        if (curve.currentStage === 0) {
            this.ctx.lineTo(this.lastMousePos.x, this.lastMousePos.y);
        } else if (curve.currentStage === 1) {
            this.ctx.quadraticCurveTo(
                curve.points[1].x, curve.points[1].y,
                this.lastMousePos.x, this.lastMousePos.y
            );
        }
        this.ctx.stroke();
    }
    drawPolygonPreview() {
        const polygon = this.currentElement;
        if (polygon.points.length === 0) return;
        this.ctx.beginPath();
        this.ctx.moveTo(polygon.points[0].x, polygon.points[0].y);
        for (let i = 1; i < polygon.points.length; i++) {
            this.ctx.lineTo(polygon.points[i].x, polygon.points[i].y);
        }
        this.ctx.lineTo(this.lastMousePos.x, this.lastMousePos.y);
        this.ctx.stroke();
    }
    drawPolylinePreview() {
        const polyline = this.currentElement;
        if (polyline.points.length === 0) return;
        this.ctx.beginPath();
        this.ctx.moveTo(polyline.points[0].x, polyline.points[0].y);
        for (let i = 1; i < polyline.points.length; i++) {
            this.ctx.lineTo(polyline.points[i].x, polyline.points[i].y);
        }
        this.ctx.lineTo(this.lastMousePos.x, this.lastMousePos.y);
        this.ctx.stroke();
    }
    drawModificationHandles(element) {
        const center = element.rotationCenter || this.getElementCenter(element);
        if (this.currentTool === 'rotate') {
            this.ctx.fillStyle = '#e53e3e';
            this.ctx.beginPath();
            this.ctx.arc(center.x, center.y, 6, 0, Math.PI * 2);
            this.ctx.fill();
            this.ctx.strokeStyle = '#ffffff';
            this.ctx.lineWidth = 2;
            this.ctx.stroke();
            this.ctx.strokeStyle = '#ffffff';
            this.ctx.lineWidth = 1;
            this.ctx.beginPath();
            this.ctx.moveTo(center.x - 4, center.y);
            this.ctx.lineTo(center.x + 4, center.y);
            this.ctx.moveTo(center.x, center.y - 4);
            this.ctx.lineTo(center.x, center.y + 4);
            this.ctx.stroke();
        }
        if (element.points && (this.currentTool === 'edit' ||
            (element.type === 'rectangle' && this.currentTool === 'rotate'))) {
            this.drawEditPoints(element);
        }
        if (this.currentTool === 'scale') {
            let corners;
            if (element.type === 'rectangle' && element.points) {
                corners = [
                    { x: element.points[0].x, y: element.points[0].y },
                    { x: element.points[1].x, y: element.points[1].y },
                    { x: element.points[2].x, y: element.points[2].y },
                    { x: element.points[3].x, y: element.points[3].y }
                ];
            } else {
                const bounds = this.getElementBounds(element);
                corners = [
                    { x: bounds.minX, y: bounds.minY },
                    { x: bounds.maxX, y: bounds.minY },
                    { x: bounds.maxX, y: bounds.maxY },
                    { x: bounds.minX, y: bounds.maxY }
                ];
            }
            corners.forEach(corner => {
                this.ctx.fillStyle = '#805ad5';
                this.ctx.fillRect(corner.x - 6, corner.y - 6, 12, 12);
                this.ctx.strokeStyle = '#ffffff';
                this.ctx.lineWidth = 2;
                this.ctx.strokeRect(corner.x - 6, corner.y - 6, 12, 12);
            });
        }
    }
    drawEditPoints(element) {
        if (!element.points) return;
        element.points.forEach((point, index) => {
            const isActive = this.selectedPoint && this.selectedPoint.index === index;
            this.ctx.fillStyle = isActive ? '#00ff00' : '#f56565';
            this.ctx.beginPath();
            this.ctx.arc(point.x, point.y, 8, 0, Math.PI * 2);
            this.ctx.fill();
            this.ctx.strokeStyle = '#ffffff';
            this.ctx.lineWidth = 2;
            this.ctx.stroke();
        });
    }
    drawCurve(curve, isSelected) {
        if (curve.points.length < 3) return;
        this.ctx.beginPath();
        this.ctx.moveTo(curve.points[0].x, curve.points[0].y);
        this.ctx.quadraticCurveTo(
            curve.points[1].x, curve.points[1].y,
            curve.points[2].x, curve.points[2].y
        );
        this.ctx.stroke();
    }
    drawPolygon(polygon, isSelected) {
        if (polygon.points.length < 2) return;
        this.ctx.beginPath();
        this.ctx.moveTo(polygon.points[0].x, polygon.points[0].y);
        for (let i = 1; i < polygon.points.length; i++) {
            this.ctx.lineTo(polygon.points[i].x, polygon.points[i].y);
        }
        if (polygon.closed) {
            this.ctx.closePath();
            this.ctx.fill();
        }
        this.ctx.stroke();
    }
    drawPolyline(polyline, isSelected) {
        if (polyline.points.length < 2) return;
        this.ctx.beginPath();
        this.ctx.moveTo(polyline.points[0].x, polyline.points[0].y);
        for (let i = 1; i < polyline.points.length; i++) {
            this.ctx.lineTo(polyline.points[i].x, polyline.points[i].y);
        }
        this.ctx.stroke();
    }
    getMousePos(e) {
        if (!this.canvas) return { x: 0, y: 0 };

        const rect = this.canvas.getBoundingClientRect();
        const screenX = e.clientX - rect.left;
        const screenY = e.clientY - rect.top;

        return this.screenToGlobal(screenX, screenY);
    }
    getElementCenter(element) {
        let center = { x: 0, y: 0 };
        switch (element.type) {
            case 'rectangle':
                if (element.points && element.points.length === 4) {
                    const xs = element.points.map(p => p.x);
                    const ys = element.points.map(p => p.y);
                    center = {
                        x: (Math.min(...xs) + Math.max(...xs)) / 2,
                        y: (Math.min(...ys) + Math.max(...ys)) / 2
                    };
                } else {
                    center = {
                        x: element.x + element.width / 2,
                        y: element.y + element.height / 2
                    };
                }
                break;
            case 'line':
                center = {
                    x: element.x + element.width / 2,
                    y: element.y + element.height / 2
                };
                break;
            case 'polyline':
                if (element.points && element.points.length > 0) {
                    const first = element.points[0];
                    const last = element.points[element.points.length - 1];
                    center = {
                        x: (first.x + last.x) / 2,
                        y: (first.y + last.y) / 2
                    };
                }
                break;
            case 'circle':
                center = { x: element.cx, y: element.cy };
                break;
            case 'curve':
            case 'polygon':
                const bounds = this.getElementBounds(element);
                center = {
                    x: bounds.minX + (bounds.maxX - bounds.minX) / 2,
                    y: bounds.minY + (bounds.maxY - bounds.minY) / 2
                };
                break;
        }
        return center;
    }
    getElementBounds(element) {
        let bounds = { minX: 0, maxX: 0, minY: 0, maxY: 0 };
        switch (element.type) {
            case 'rectangle':
                if (element.points && element.points.length === 4) {
                    const xs = element.points.map(p => p.x);
                    const ys = element.points.map(p => p.y);
                    bounds = {
                        minX: Math.min(...xs),
                        maxX: Math.max(...xs),
                        minY: Math.min(...ys),
                        maxY: Math.max(...ys)
                    };
                } else {
                    bounds = {
                        minX: element.x,
                        maxX: element.x + element.width,
                        minY: element.y,
                        maxY: element.y + element.height
                    };
                }
                break;
            case 'line':
                const x1 = element.x, x2 = element.x + element.width;
                const y1 = element.y, y2 = element.y + element.height;
                bounds = {
                    minX: Math.min(x1, x2),
                    maxX: Math.max(x1, x2),
                    minY: Math.min(y1, y2),
                    maxY: Math.max(y1, y2)
                };
                break;
            case 'polyline':
                if (!element.points || element.points.length === 0) {
                    bounds = { minX: 0, maxX: 0, minY: 0, maxY: 0 };
                } else {
                    const xs = element.points.map(p => p.x);
                    const ys = element.points.map(p => p.y);
                    bounds = {
                        minX: Math.min(...xs),
                        maxX: Math.max(...xs),
                        minY: Math.min(...ys),
                        maxY: Math.max(...ys)
                    };
                }
                break;
            case 'circle':
                bounds = {
                    minX: element.cx - element.r,
                    maxX: element.cx + element.r,
                    minY: element.cy - element.r,
                    maxY: element.cy + element.r
                };
                break;
            case 'curve':
            case 'polygon':
                if (!element.points || element.points.length === 0) {
                    bounds = { minX: 0, maxX: 0, minY: 0, maxY: 0 };
                } else {
                    const xs = element.points.map(p => p.x);
                    const ys = element.points.map(p => p.y);
                    bounds = {
                        minX: Math.min(...xs),
                        maxX: Math.max(...xs),
                        minY: Math.min(...ys),
                        maxY: Math.max(...ys)
                    };
                }
                break;
        }
        return bounds;
    }
    findElementAtPos(pos, findAll = false, threshold = 10) {
        const foundElements = [];
        for (let i = 0; i < this.elements.length; i++) {
            const element = this.elements[i];
            if (this.isPointInElement(pos, element, threshold)) {
                if (!findAll) {
                    return element;
                }
                foundElements.push({ element, index: i });
            }
        }
        if (findAll && foundElements.length > 0) {
            return foundElements[foundElements.length - 1].element;
        }
        return null;
    }
    isPointInElement(pos, element, threshold = 10) {
        switch (element.type) {
            case 'rectangle':
                if (element.points && element.points.length === 4) {
                    return this.isPointInPolygon(pos, element.points) ||
                        this.isPointNearPolygon(pos, element.points, threshold);
                } else {
                    return pos.x >= element.x - threshold && pos.x <= element.x + element.width + threshold &&
                        pos.y >= element.y - threshold && pos.y <= element.y + element.height + threshold;
                }
            case 'line':
                return this.isPointNearLine(pos,
                    { x: element.x, y: element.y },
                    { x: element.x + element.width, y: element.y + element.height },
                    threshold
                );
            case 'polyline':
                return this.isPointNearPolyline(pos, element.points, threshold);
            case 'circle':
                const distance = Math.sqrt(
                    Math.pow(pos.x - element.cx, 2) +
                    Math.pow(pos.y - element.cy, 2)
                );
                return distance <= element.r + threshold;
            case 'curve':
                return this.isPointNearCurve(pos, element.points, threshold);
            case 'polygon':
                return this.isPointInPolygon(pos, element.points) ||
                    this.isPointNearPolygon(pos, element.points, threshold);
        }
        return false;
    }
    isPointNearPolyline(pos, points, threshold) {
        for (let i = 0; i < points.length - 1; i++) {
            const p1 = points[i];
            const p2 = points[i + 1];
            if (this.isPointNearLine(pos, p1, p2, threshold)) {
                return true;
            }
        }
        return false;
    }
    isPointNearLine(pos, start, end, threshold) {
        const A = pos.x - start.x;
        const B = pos.y - start.y;
        const C = end.x - start.x;
        const D = end.y - start.y;
        const dot = A * C + B * D;
        const len_sq = C * C + D * D;
        let param = -1;
        if (len_sq !== 0) param = dot / len_sq;
        let xx, yy;
        if (param < 0) {
            xx = start.x;
            yy = start.y;
        } else if (param > 1) {
            xx = end.x;
            yy = end.y;
        } else {
            xx = start.x + param * C;
            yy = start.y + param * D;
        }
        const dx = pos.x - xx;
        const dy = pos.y - yy;
        return Math.sqrt(dx * dx + dy * dy) < threshold;
    }
    isPointNearCurve(pos, points, threshold) {
        if (points.length < 3) return false;
        for (let t = 0; t <= 1; t += 0.05) {
            const pointOnCurve = this.getPointOnCurve(t, points);
            const dx = pos.x - pointOnCurve.x;
            const dy = pos.y - pointOnCurve.y;
            if (Math.sqrt(dx * dx + dy * dy) < threshold) {
                return true;
            }
        }
        return false;
    }
    getPointOnCurve(t, points) {
        const x = Math.pow(1 - t, 2) * points[0].x + 2 * (1 - t) * t * points[1].x + Math.pow(t, 2) * points[2].x;
        const y = Math.pow(1 - t, 2) * points[0].y + 2 * (1 - t) * t * points[1].y + Math.pow(t, 2) * points[2].y;
        return { x, y };
    }
    isPointNearPolygon(pos, points, threshold) {
        for (let i = 0; i < points.length; i++) {
            const p1 = points[i];
            const p2 = points[(i + 1) % points.length];
            if (this.isPointNearLine(pos, p1, p2, threshold)) {
                return true;
            }
        }
        return false;
    }
    isPointInPolygon(point, polygon) {
        let inside = false;
        for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
            const xi = polygon[i].x, yi = polygon[i].y;
            const xj = polygon[j].x, yj = polygon[j].y;
            const intersect = ((yi > point.y) !== (yj > point.y)) &&
                (point.x < (xj - xi) * (point.y - yi) / (yj - yi) + xi);
            if (intersect) inside = !inside;
        }
        return inside;
    }
    updateElementProperties(element) {
        if (!element || !element.points) return;
        switch (element.type) {
            case 'rectangle':
                if (element.points.length === 4 && !element.isRotated) {
                    const bounds = this.getElementBounds(element);
                    element.x = bounds.minX;
                    element.y = bounds.minY;
                    element.width = bounds.maxX - bounds.minX;
                    element.height = bounds.maxY - bounds.minY;
                }
                break;
            case 'line':
                if (element.points.length >= 2) {
                    const p1 = element.points[0];
                    const p2 = element.points[1];
                    element.x = p1.x;
                    element.y = p1.y;
                    element.width = p2.x - p1.x;
                    element.height = p2.y - p1.y;
                }
                break;
            case 'circle':
                if (element.points.length >= 2) {
                    const center = element.points[0];
                    const radiusPoint = element.points[1];
                    element.cx = center.x;
                    element.cy = center.y;
                    element.r = Math.sqrt(
                        Math.pow(radiusPoint.x - center.x, 2) +
                        Math.pow(radiusPoint.y - center.y, 2)
                    );
                }
                break;
        }
    }
    updateCursor(pos) {
        if (!this.canvas) return;
        let cursor = 'default';
        if (this.modificationTools.includes(this.currentTool) && this.selectedElement) {
            const center = this.selectedElement.rotationCenter || this.getElementCenter(this.selectedElement);
            if (this.currentTool === 'rotate') {
                if (this.isPointInElement(pos, this.selectedElement, 20)) {
                    cursor = 'grab';
                }
                const distToCenter = Math.sqrt(Math.pow(pos.x - center.x, 2) + Math.pow(pos.y - center.y, 2));
                if (distToCenter < 12) {
                    cursor = 'move';
                }
            }
            else if (this.currentTool === 'move') {
                if (this.isPointInElement(pos, this.selectedElement, 20)) {
                    cursor = 'grab';
                }
            }
            else if (this.currentTool === 'edit') {
                const handle = this.findPointAtPos(pos, this.selectedElement, 15);
                if (handle) {
                    cursor = 'pointer';
                }
            }
            else if (this.currentTool === 'scale') {
                const handle = this.findScaleHandle(pos, this.selectedElement);
                if (handle) {
                    switch (handle.corner) {
                        case 'top-left':
                        case 'bottom-right':
                            cursor = 'nwse-resize';
                            break;
                        case 'top-right':
                        case 'bottom-left':
                            cursor = 'nesw-resize';
                            break;
                    }
                }
            }
        }
        else if (this.clickTools.includes(this.currentTool)) {
            cursor = 'crosshair';
        }
        this.canvas.style.cursor = cursor;
    }
    startDrawingZone() {
    }
    getAudioZones() {
        return this.elements;
    }
    exportForSampler() {
        return {
            audio_zones: this.elements.map((element, index) => ({
                id: `zone_${index}`,
                type: element.type,
                bounds: element.type === 'rectangle' ? {
                    min_x: element.x,
                    max_x: element.x + element.width,
                    min_y: element.y,
                    max_y: element.y + element.height
                } : null
            }))
        };
    }
}