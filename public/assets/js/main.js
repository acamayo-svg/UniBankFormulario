(function () {
    var root = document.documentElement;
    var stored = localStorage.getItem('banca-theme');
    if (stored === 'light' || stored === 'dark') {
        root.setAttribute('data-theme', stored);
    }

    var btn = document.getElementById('themeBtn');
    var label = document.getElementById('themeLabel');
    var form = document.getElementById('registroForm');
    var submitBtn = document.getElementById('submitBtn');
    var cancelEditBtn = document.getElementById('cancelEditBtn');
    var formHint = document.getElementById('formHint');
    var tableBody = document.getElementById('usuariosTableBody');
    var tableEmpty = document.getElementById('tableEmpty');
    var alertEl = document.getElementById('successAlert');
    var alertMessage = document.getElementById('alertMessage');
    var mongoPortLog = document.getElementById('mongoPortLog');
    var mongoStatusText = mongoPortLog ? mongoPortLog.querySelector('.status-text') : null;
    var editingId = null;

    function syncLabel() {
        var t = root.getAttribute('data-theme');
        label.textContent = t === 'dark' ? 'Modo claro' : 'Modo oscuro';
    }

    function formatDate(dateIso) {
        if (!dateIso) return '-';
        var parsed = new Date(dateIso);
        if (Number.isNaN(parsed.getTime())) return '-';
        return parsed.toLocaleDateString('es-CO');
    }

    function toInputDate(dateIso) {
        if (!dateIso) return '';
        var parsed = new Date(dateIso);
        if (Number.isNaN(parsed.getTime())) return '';
        return parsed.toISOString().slice(0, 10);
    }

    function showAlert(message, isError) {
        alertMessage.textContent = message;
        alertEl.classList.add('show');
        alertEl.style.borderColor = isError ? 'rgba(239, 68, 68, 0.4)' : 'rgba(34, 197, 94, 0.35)';
        alertEl.style.background = isError ? 'rgba(239, 68, 68, 0.14)' : 'rgba(34, 197, 94, 0.12)';
    }

    function clearAlert() {
        alertEl.classList.remove('show');
    }

    function resetFormMode() {
        editingId = null;
        form.reset();
        submitBtn.textContent = 'Guardar usuario';
        cancelEditBtn.classList.add('hidden');
        formHint.textContent =
            'La información suministrada está protegida bajo nuestras políticas de tratamiento de datos personales.';
    }

    function setEditMode(user) {
        editingId = user._id;
        submitBtn.textContent = 'Actualizar usuario';
        cancelEditBtn.classList.remove('hidden');
        formHint.textContent = 'Modo edición activo. Actualiza los datos y guarda los cambios.';
        form.nombre.value = user.nombre || '';
        form.email.value = user.email || '';
        form.telefono.value = user.telefono || '';
        form.tipo_identificacion.value = user.tipoIdentificacion || '';
        form.numero_identificacion.value = user.numeroIdentificacion || '';
        form.direccion.value = user.direccion || '';
        form.fecha_nacimiento.value = toInputDate(user.fechaNacimiento);
        form.fecha_expedicion_documento.value = toInputDate(user.fechaExpedicionDocumento);
        showAlert('Editando usuario seleccionado.', false);
    }

    function renderUsuarios(usuarios) {
        tableBody.innerHTML = '';
        tableEmpty.classList.toggle('hidden', usuarios.length > 0);

        usuarios.forEach(function (user) {
            var row = document.createElement('tr');

            var nombreCell = document.createElement('td');
            nombreCell.textContent = user.nombre || '-';

            var documentoCell = document.createElement('td');
            documentoCell.textContent = (user.tipoIdentificacion || '-') + ' ' + (user.numeroIdentificacion || '-');
            var edadSub = document.createElement('div');
            edadSub.className = 'table-doc';
            edadSub.textContent = 'Edad: ' + (user.edad ?? '-');
            documentoCell.appendChild(edadSub);

            var contactoCell = document.createElement('td');
            contactoCell.textContent = user.email || '-';
            var telefonoSub = document.createElement('div');
            telefonoSub.className = 'table-sub';
            telefonoSub.textContent = user.telefono || '-';
            contactoCell.appendChild(telefonoSub);

            var fechasCell = document.createElement('td');
            fechasCell.textContent = 'Nacimiento: ' + formatDate(user.fechaNacimiento);
            var expSub = document.createElement('div');
            expSub.className = 'table-sub';
            expSub.textContent = 'Expedición: ' + formatDate(user.fechaExpedicionDocumento);
            fechasCell.appendChild(expSub);

            var actionsCell = document.createElement('td');
            actionsCell.className = 'table-actions';

            var editBtn = document.createElement('button');
            editBtn.type = 'button';
            editBtn.className = 'btn-table';
            editBtn.textContent = 'Editar';
            editBtn.addEventListener('click', function () {
                setEditMode(user);
            });

            var deleteBtn = document.createElement('button');
            deleteBtn.type = 'button';
            deleteBtn.className = 'btn-table btn-danger';
            deleteBtn.textContent = 'Eliminar';
            deleteBtn.addEventListener('click', function () {
                if (!confirm('¿Seguro que deseas eliminar este usuario?')) return;
                deleteUsuario(user._id);
            });

            actionsCell.appendChild(editBtn);
            actionsCell.appendChild(deleteBtn);

            row.appendChild(nombreCell);
            row.appendChild(documentoCell);
            row.appendChild(contactoCell);
            row.appendChild(fechasCell);
            row.appendChild(actionsCell);
            tableBody.appendChild(row);
        });
    }

    async function loadUsuarios() {
        try {
            var response = await fetch('/api/usuarios');
            if (!response.ok) throw new Error();
            var usuarios = await response.json();
            renderUsuarios(usuarios);
        } catch (error) {
            showAlert('No se pudo obtener la lista de usuarios.', true);
        }
    }

    async function loadMongoStatus() {
        if (!mongoPortLog || !mongoStatusText) return;
        try {
            var response = await fetch('/api/mongo-status');
            if (!response.ok) throw new Error();
            var status = await response.json();
            var portText = status.activePort ? 'Puerto ' + status.activePort : 'Puerto desconocido';
            var hostText = status.activeHost || 'host desconocido';
            mongoPortLog.classList.remove('disconnected');
            mongoPortLog.classList.add('connected');
            mongoStatusText.textContent = 'BD activa · ' + portText;
            mongoPortLog.title = 'Conectado a ' + hostText;
            console.log('[MongoDB] Nodo activo:', hostText);
        } catch (error) {
            mongoPortLog.classList.remove('connected');
            mongoPortLog.classList.add('disconnected');
            mongoStatusText.textContent = 'BD sin conexión';
            mongoPortLog.title = 'Sin conexión con MongoDB';
            console.error('[MongoDB] No se pudo consultar el nodo activo.');
        }
    }

    async function deleteUsuario(id) {
        try {
            var response = await fetch('/api/usuarios/' + encodeURIComponent(id), { method: 'DELETE' });
            if (!response.ok) throw new Error();
            showAlert('Usuario eliminado correctamente.', false);
            if (editingId === id) resetFormMode();
            loadUsuarios();
        } catch (error) {
            showAlert('No fue posible eliminar el usuario.', true);
        }
    }

    function getPayload() {
        return {
            nombre: form.nombre.value.trim(),
            email: form.email.value.trim(),
            telefono: form.telefono.value.trim(),
            tipo_identificacion: form.tipo_identificacion.value.trim(),
            numero_identificacion: form.numero_identificacion.value.trim(),
            direccion: form.direccion.value.trim(),
            fecha_nacimiento: form.fecha_nacimiento.value,
            fecha_expedicion_documento: form.fecha_expedicion_documento.value,
        };
    }

    async function onSubmit(event) {
        event.preventDefault();
        clearAlert();
        var endpoint = editingId
            ? '/api/usuarios/' + encodeURIComponent(editingId)
            : '/api/usuarios';
        var method = editingId ? 'PUT' : 'POST';

        try {
            var response = await fetch(endpoint, {
                method: method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(getPayload()),
            });
            if (!response.ok) {
                var body = await response.json().catch(function () {
                    return { error: 'No se pudo guardar la información' };
                });
                throw new Error(body.error || 'No se pudo guardar');
            }
            showAlert(editingId ? 'Usuario actualizado correctamente.' : 'Usuario registrado correctamente.', false);
            resetFormMode();
            loadUsuarios();
        } catch (error) {
            showAlert(error.message || 'Error al guardar el usuario.', true);
        }
    }

    syncLabel();
    btn.addEventListener('click', function () {
        var next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
        root.setAttribute('data-theme', next);
        localStorage.setItem('banca-theme', next);
        syncLabel();
    });

    form.addEventListener('submit', onSubmit);
    cancelEditBtn.addEventListener('click', function () {
        resetFormMode();
        clearAlert();
    });

    if (window.location.search.indexOf('exito=1') !== -1) {
        showAlert('Registro recibido correctamente. Conservaremos sus datos de forma segura.', false);
        window.history.replaceState({}, document.title, window.location.pathname);
    }

    loadMongoStatus();
    setInterval(loadMongoStatus, 10000);
    loadUsuarios();
})();
