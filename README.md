# 🚀 Scalable Thread Management Library (STML)

A high-performance **thread management system** designed to efficiently handle concurrent task execution using thread pools, load balancing, and real-time monitoring via a web dashboard.

---

## 📌 Project Overview

The **Scalable Thread Management Library (STML)** is an Operating Systems project that demonstrates core OS concepts such as:

* Thread creation & lifecycle management
* Thread pooling
* Task scheduling (FIFO & Priority)
* Synchronization & race condition handling
* Load balancing across threads

Additionally, the project includes a **modern web-based dashboard** to visualize thread activity, task execution, and system performance in real time.

---

## 🧠 Key Features

### ⚙️ Core System

* ✅ Thread Pool Implementation
* ✅ Dynamic Task Queue
* ✅ Efficient Resource Utilization
* ✅ Synchronization using Locks/Mutex
* ✅ Scalable Architecture

### 🌐 Web Dashboard

* 📊 Real-time thread monitoring
* 📈 Task execution visualization
* 📋 Active & completed task tracking
* 🎨 Modern UI (Dark Theme: `#75001B`, `#161616`)

### 🔗 API Integration

* REST APIs for communication:

  * `/add-task`
  * `/status`
  * `/logs`

---

## 🏗️ Tech Stack

| Layer       | Technology                |
| ----------- | ------------------------- |
| Core Logic  | Java (Multithreading)     |
| Backend API | Node.js + Express         |
| Frontend    | React.js                  |
| Styling     | CSS / Tailwind (optional) |

---

## 📂 Project Structure

```
STML/
│
├── backend/                # Node.js API
│   ├── server.js
│   └── routes/
│
├── thread-library/         # Core Java logic
│   ├── ThreadPoolManager.java
│   ├── Task.java
│   └── Worker.java
│
├── frontend/               # React dashboard
│   ├── src/
│   ├── public/
│   └── package.json
│
├── docs/                   # Report / diagrams
│
└── README.md
```

---

## ⚙️ Installation & Setup

### 🔹 1. Clone Repository

```bash
git clone https://github.com/your-username/STML.git
cd STML
```

---

### 🔹 2. Run Java Thread Library

```bash
cd thread-library
javac *.java
java Main
```

---

### 🔹 3. Start Backend Server

```bash
cd backend
npm install
node server.js
```

---

### 🔹 4. Run Frontend

```bash
cd frontend
npm install
npm start
```

---

## 📊 How It Works

1. User submits tasks via UI or API
2. Tasks are added to the queue
3. Thread pool picks tasks and executes them
4. Backend tracks execution
5. Frontend displays real-time updates

---

## 🚀 Advanced Features (Optional)

* 🔥 Dynamic thread scaling
* 🔥 Priority-based scheduling
* 🔥 Deadlock simulation
* 🔥 WebSocket-based live updates

---

## 🧪 Sample Output

```
Executing Task 1 by Thread-1
Executing Task 2 by Thread-2
Task Completed Successfully
```

---

## 🎯 Learning Outcomes

* Deep understanding of **multithreading concepts**
* Practical implementation of **OS scheduling**
* Experience with **full-stack system design**
* Real-world application of **concurrency control**

---


## 📜 License

This project is for educational purposes.
