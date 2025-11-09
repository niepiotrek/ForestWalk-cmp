class ForestWalkApp {
    constructor() {
        
        
        try {
            this.mapEditor = new SimpleMapEditor('map-canvas');
            
        } catch (error) {
            console.error('❌ Error creating MapEditor:', error);
            this.mapEditor = null;
        }
        
        this.audioManager = new AudioManager();
        this.currentProject = null;
        
        this.initEventListeners();
    }
    
    initEventListeners() {
        const safeAddListener = (id, event, handler) => {
            const element = document.getElementById(id);
            if (element) {
                element.addEventListener(event, handler);
            }
        };
        
        safeAddListener('btn-load-map', 'click', () => {
            document.getElementById('file-input').click();
        });
        
        safeAddListener('btn-draw-zone', 'click', () => {
            if (this.mapEditor) {
                this.mapEditor.startDrawingZone();
            }
        });
        
        safeAddListener('btn-save-project', 'click', () => {
            this.saveProject();
        });
        
        safeAddListener('btn-export-json', 'click', () => {
            this.exportToJSON();
        });
        
        const toolButtons = document.querySelectorAll('.tool-btn');
        toolButtons.forEach(btn => {
            btn.addEventListener('click', (e) => {
                if (this.mapEditor) {
                    this.mapEditor.currentTool = e.target.dataset.tool;
                }
                
                toolButtons.forEach(b => b.classList.remove('active'));
                e.target.classList.add('active');
            });
        });
    }
    
    saveProject() {
        const projectData = {
            map: this.mapEditor ? this.mapEditor.getMapData() : null,
            audioZones: this.mapEditor ? this.mapEditor.getAudioZones() : [],
            metadata: {
                name: 'ForestWalk Project',
                created: new Date().toISOString()
            }
        };
        
        localStorage.setItem('forestWalkProject', JSON.stringify(projectData));
        alert('Projekt zapisany!');
    }
    
    exportToJSON() {
        if (!this.mapEditor) return;
        
        const exportData = this.mapEditor.exportForSampler();
        const dataStr = JSON.stringify(exportData, null, 2);
        const dataBlob = new Blob([dataStr], {type: 'application/json'});
        
        const link = document.createElement('a');
        link.href = URL.createObjectURL(dataBlob);
        link.download = 'forestwalk-config.json';
        link.click();
    }
}

document.addEventListener('DOMContentLoaded', () => {
    new ForestWalkApp();
});