import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
    getFirestore, collection, addDoc, onSnapshot,
    deleteDoc, doc, query, orderBy
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import {
    getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

// ==========================================
// CONFIGURACIÓN DE FIREBASE Y ACCESO
// ==========================================
const firebaseConfig = {
    apiKey: "AIzaSyCYscMrtwwOrNJeIFJ1KUzt24rAtsXvhpE",
    authDomain: "mis-gastos-76a50.firebaseapp.com",
    projectId: "mis-gastos-76a50",
    storageBucket: "mis-gastos-76a50.firebasestorage.app",
    messagingSenderId: "952216540611",
    appId: "1:952216540611:web:d49a52c945bc8e666f9976"
};

const CORREO_AUTORIZADO = "angeljesusanampadiaz@gmail.com";
const CATEGORIAS_VALIDAS = ["Comida", "Gaming", "Transporte", "Estudios", "Otros"];
const MAX_BASE64_LENGTH = 900000;

// Inicializar Firebase
const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app);
const provider = new GoogleAuthProvider();
const gastosRef = collection(db, "gastos");

// Elementos de Auth
const authGate = document.getElementById("auth-gate");
const mainApp = document.getElementById("main-app");
const btnLoginGoogle = document.getElementById("btn-login-google");
const btnLogout = document.getElementById("btn-logout");
const userBadge = document.getElementById("user-badge");
const authStatusMsg = document.getElementById("auth-status-msg");

// Elementos del DOM
const form = document.getElementById("gasto-form");
const btnSubmit = form.querySelector("button[type='submit']");
const inputCamara = document.getElementById("input-camara");
const inputGaleria = document.getElementById("input-galeria");
const previewContainer = document.getElementById("preview-container");
const imagePreview = document.getElementById("image-preview");
const removeImgBtn = document.getElementById("remove-img-btn");
const fileStatus = document.getElementById("file-status");
const listaGastos = document.getElementById("lista-gastos");
const totalGastadoEl = document.getElementById("total-gastado");
const totalItemsEl = document.getElementById("total-items");
const filtroCategoria = document.getElementById("filtro-categoria");

// Modal elementos
const modal = document.getElementById("image-modal");
const modalImg = document.getElementById("modal-img");
const modalCaption = document.getElementById("modal-caption");
const closeModal = document.getElementById("close-modal");

let imagenComprimidaActual = null;
let todosLosGastos = [];
let unsubscribeGastos = null;

function esUsuarioAutorizado(user) {
    return Boolean(
        user &&
        typeof user.email === "string" &&
        user.email.trim().toLowerCase() === CORREO_AUTORIZADO.toLowerCase()
    );
}

function limpiarVistaPrivada() {
    if (unsubscribeGastos) {
        unsubscribeGastos();
        unsubscribeGastos = null;
    }
    todosLosGastos = [];
    userBadge.textContent = "";
    listaGastos.innerHTML = "";
    totalGastadoEl.textContent = "S/ 0.00";
    totalItemsEl.textContent = "0";
}

function resetearFormularioImagen() {
    imagenComprimidaActual = null;
    inputCamara.value = "";
    inputGaleria.value = "";
    imagePreview.src = "";
    previewContainer.classList.add("hidden");
    fileStatus.textContent = "Ninguna imagen seleccionada";
    fileStatus.style.color = "#8b9bb4";
}

// Iniciar sesión con Google
btnLoginGoogle.addEventListener("click", async () => {
    authStatusMsg.textContent = "";
    btnLoginGoogle.disabled = true;
    btnLoginGoogle.textContent = "VERIFICANDO...";
    try {
        await signInWithPopup(auth, provider);
    } catch (error) {
        console.error("Error de login:", error);
        authStatusMsg.textContent = "No se pudo completar el inicio de sesión.";
    } finally {
        btnLoginGoogle.disabled = false;
        btnLoginGoogle.textContent = "CONTINUAR CON GOOGLE";
    }
});

// Cerrar sesión
btnLogout.addEventListener("click", async () => {
    limpiarVistaPrivada();
    resetearFormularioImagen();
    form.reset();
    try {
        await signOut(auth);
    } catch (error) {
        console.error("Error al cerrar sesión:", error);
    }
});

// Vigilar estado de autenticación
onAuthStateChanged(auth, async (user) => {
    if (esUsuarioAutorizado(user)) {
        authGate.style.display = "none";
        mainApp.style.display = "block";
        userBadge.textContent = `SESIÓN: ${user.email}`;
        authStatusMsg.textContent = "";
        iniciarEscuchaGastos();
    } else if (user) {
        limpiarVistaPrivada();
        mainApp.style.display = "none";
        authGate.style.display = "flex";
        authStatusMsg.textContent = `La cuenta ${user.email} no está autorizada para este inventario.`;
        try {
            await signOut(auth);
        } catch (error) {
            console.error("Error al cerrar sesión no autorizada:", error);
        }
    } else {
        limpiarVistaPrivada();
        mainApp.style.display = "none";
        authGate.style.display = "flex";
    }
});

// Comprimir imagen de forma segura para evitar bloqueos y exceder límites de Firestore
function comprimirImagen(file, maxWidth = 800, quality = 0.7) {
    return new Promise((resolve, reject) => {
        if (!file || !file.type.startsWith("image/")) {
            reject(new Error("El archivo seleccionado no es una imagen válida."));
            return;
        }

        const reader = new FileReader();
        reader.onerror = () => reject(new Error("No se pudo leer el archivo."));
        reader.onload = (event) => {
            const img = new Image();
            img.onerror = () => reject(new Error("No se pudo decodificar la imagen."));
            img.onload = () => {
                try {
                    const canvas = document.createElement("canvas");
                    let width = img.width;
                    let height = img.height;

                    if (width > maxWidth) {
                        height = Math.round((height * maxWidth) / width);
                        width = maxWidth;
                    }

                    canvas.width = width;
                    canvas.height = height;
                    const ctx = canvas.getContext("2d");
                    ctx.drawImage(img, 0, 0, width, height);

                    let dataUrl = canvas.toDataURL("image/jpeg", quality);
                    if (dataUrl.length > MAX_BASE64_LENGTH) {
                        dataUrl = canvas.toDataURL("image/jpeg", 0.45);
                    }
                    if (dataUrl.length > MAX_BASE64_LENGTH) {
                        reject(new Error("La imagen sigue siendo muy pesada para guardarse en la base de datos."));
                        return;
                    }

                    resolve(dataUrl);
                } catch (err) {
                    reject(err);
                }
            };
            img.src = event.target.result;
        };
        reader.readAsDataURL(file);
    });
}

async function procesarArchivoSeleccionado(file) {
    if (!file) return;
    fileStatus.textContent = "⏳ Optimizando imagen...";
    fileStatus.style.color = "#00f3ff";

    try {
        imagenComprimidaActual = await comprimirImagen(file);
        imagePreview.src = imagenComprimidaActual;
        previewContainer.classList.remove("hidden");
        fileStatus.textContent = "✅ Imagen lista para guardar";
        fileStatus.style.color = "#0aff68";
    } catch (error) {
        console.error("Error de imagen:", error);
        resetearFormularioImagen();
        fileStatus.textContent = error.message || "Error al procesar la imagen";
        fileStatus.style.color = "#ff5566";
    }
}

inputCamara.addEventListener("change", function () {
    procesarArchivoSeleccionado(this.files[0]);
});

inputGaleria.addEventListener("change", function () {
    procesarArchivoSeleccionado(this.files[0]);
});

removeImgBtn.addEventListener("click", resetearFormularioImagen);

// Guardar gasto en la nube
form.addEventListener("submit", async (e) => {
    e.preventDefault();

    if (!esUsuarioAutorizado(auth.currentUser)) {
        alert("Debes iniciar sesión con tu cuenta autorizada.");
        return;
    }

    const titulo = document.getElementById("titulo").value.trim();
    const monto = Number.parseFloat(document.getElementById("monto").value);
    const categoriaRaw = document.getElementById("categoria").value;
    const categoria = CATEGORIAS_VALIDAS.includes(categoriaRaw) ? categoriaRaw : "Otros";
    const notas = document.getElementById("notas").value.trim();

    if (!titulo) {
        alert("Ingresa un concepto o título para el gasto.");
        return;
    }

    if (!Number.isFinite(monto) || monto <= 0) {
        alert("Ingresa un monto válido mayor a 0.");
        return;
    }

    btnSubmit.disabled = true;
    btnSubmit.textContent = "SINCRONIZANDO...";

    try {
        const nuevoGasto = {
            titulo,
            monto,
            categoria,
            notas,
            imagen: imagenComprimidaActual || null,
            timestamp: Date.now(),
            fecha: new Date().toLocaleDateString("es-PE", {
                day: "2-digit",
                month: "short",
                year: "numeric",
                hour: "2-digit",
                minute: "2-digit"
            })
        };

        await addDoc(gastosRef, nuevoGasto);

        form.reset();
        resetearFormularioImagen();
    } catch (error) {
        console.error("Error al guardar:", error);
        alert("Error al guardar en Firebase. Verifica tu sesión, reglas y conexión.");
    } finally {
        btnSubmit.disabled = false;
        btnSubmit.textContent = "GUARDAR EN INVENTARIO";
    }
});

// Escuchar cambios en tiempo real solo cuando hay sesión válida
function iniciarEscuchaGastos() {
    if (!esUsuarioAutorizado(auth.currentUser)) {
        return;
    }

    if (unsubscribeGastos) {
        unsubscribeGastos();
    }

    const q = query(gastosRef, orderBy("timestamp", "desc"));

    unsubscribeGastos = onSnapshot(q, (snapshot) => {
        if (!esUsuarioAutorizado(auth.currentUser)) {
            limpiarVistaPrivada();
            return;
        }

        todosLosGastos = [];
        snapshot.forEach((docSnap) => {
            const data = docSnap.data();
            const montoNum = Number(data.monto);
            todosLosGastos.push({
                id: docSnap.id,
                titulo: typeof data.titulo === "string" ? data.titulo : "Sin título",
                monto: Number.isFinite(montoNum) ? montoNum : 0,
                categoria: CATEGORIAS_VALIDAS.includes(data.categoria) ? data.categoria : "Otros",
                notas: typeof data.notas === "string" ? data.notas : "",
                imagen: typeof data.imagen === "string" && data.imagen.startsWith("data:image/") ? data.imagen : null,
                fecha: typeof data.fecha === "string" ? data.fecha : ""
            });
        });
        renderizarGastos();
    }, (error) => {
        console.error("Error de lectura:", error);
        listaGastos.innerHTML = "";
        const empty = document.createElement("div");
        empty.className = "empty-state";
        const h3 = document.createElement("h3");
        h3.textContent = "[ ERROR DE ACCESO ]";
        const p = document.createElement("p");
        p.textContent = "Revisa las reglas de Firestore y tu cuenta iniciada.";
        empty.append(h3, p);
        listaGastos.appendChild(empty);
    });
}

// Renderizar tarjetas usando nodos del DOM (seguro ante caracteres especiales)
function renderizarGastos() {
    const filtro = filtroCategoria.value;

    const sumaTotal = todosLosGastos.reduce((acc, item) => acc + item.monto, 0);
    totalGastadoEl.textContent = `S/ ${sumaTotal.toFixed(2)}`;
    totalItemsEl.textContent = String(todosLosGastos.length);

    const gastosFiltrados = filtro === "Todos"
        ? todosLosGastos
        : todosLosGastos.filter((g) => g.categoria === filtro);

    listaGastos.innerHTML = "";

    if (gastosFiltrados.length === 0) {
        const empty = document.createElement("div");
        empty.className = "empty-state";
        const h3 = document.createElement("h3");
        h3.textContent = "[ INVENTARIO VACÍO ]";
        const p = document.createElement("p");
        p.textContent = "No hay gastos registrados en esta categoría todavía.";
        empty.append(h3, p);
        listaGastos.appendChild(empty);
        return;
    }

    gastosFiltrados.forEach((gasto) => {
        const card = document.createElement("div");
        card.className = "expense-card";

        if (gasto.imagen) {
            const imgWrapper = document.createElement("div");
            imgWrapper.className = "card-img-wrapper";

            const img = document.createElement("img");
            img.src = gasto.imagen;
            img.alt = gasto.titulo;

            imgWrapper.appendChild(img);
            imgWrapper.addEventListener("click", () => abrirModal(gasto.imagen, gasto.titulo));
            card.appendChild(imgWrapper);
        }

        const body = document.createElement("div");
        body.className = "card-body";

        const top = document.createElement("div");
        top.className = "card-top";

        const catTag = document.createElement("span");
        catTag.className = "cat-tag";
        catTag.textContent = gasto.categoria;

        const dateEl = document.createElement("span");
        dateEl.className = "card-date";
        dateEl.textContent = gasto.fecha;

        top.append(catTag, dateEl);

        const titleEl = document.createElement("h3");
        titleEl.className = "card-title";
        titleEl.textContent = gasto.titulo;

        const notesEl = document.createElement("p");
        notesEl.className = "card-notes";
        if (gasto.notas) {
            notesEl.textContent = gasto.notas;
        } else {
            notesEl.textContent = "Sin notas adicionales";
            notesEl.classList.add("card-notes--empty");
        }

        const footer = document.createElement("div");
        footer.className = "card-footer";

        const priceEl = document.createElement("span");
        priceEl.className = "card-price";
        priceEl.textContent = `S/ ${gasto.monto.toFixed(2)}`;

        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "btn-delete";
        delBtn.textContent = "ELIMINAR";
        delBtn.addEventListener("click", () => eliminarGasto(gasto.id));

        footer.append(priceEl, delBtn);
        body.append(top, titleEl, notesEl, footer);
        card.appendChild(body);
        listaGastos.appendChild(card);
    });
}

// Eliminar gasto con validación de sesión
async function eliminarGasto(id) {
    if (!esUsuarioAutorizado(auth.currentUser)) {
        alert("No estás autorizado para eliminar registros.");
        return;
    }

    if (!id || typeof id !== "string") {
        return;
    }

    if (confirm("¿Seguro que quieres eliminar este ítem del inventario?")) {
        try {
            await deleteDoc(doc(db, "gastos", id));
        } catch (error) {
            console.error("Error al eliminar:", error);
            alert("No se pudo eliminar el registro. Revisa tu conexión o reglas de Firestore.");
        }
    }
}

filtroCategoria.addEventListener("change", renderizarGastos);

// Modal imagen grande
function abrirModal(src, titulo) {
    modalImg.src = src;
    modalImg.alt = titulo;
    modalCaption.textContent = titulo;
    modal.classList.remove("hidden");
}

function cerrarModal() {
    modal.classList.add("hidden");
    modalImg.src = "";
}

closeModal.addEventListener("click", cerrarModal);
modal.addEventListener("click", (e) => {
    if (e.target === modal) cerrarModal();
});
document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !modal.classList.contains("hidden")) {
        cerrarModal();
    }
});
