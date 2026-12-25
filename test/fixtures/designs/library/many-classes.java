import java.util.*;

enum Card {
    STANDARD(2), STUDENT(4);

    static final int DAYS = 14;
    static final int FEE_PER_DAY = 5;
    final int books;

    Card(int books) {
        this.books = books;
    }

    static Card named(String name) {
        return valueOf(name.toUpperCase());
    }
}

public class Library {
    private final Map<String, Member> members = new HashMap<>();
    private final Map<String, Book> books = new HashMap<>();

    public boolean join(String member, String card) {
        return members.putIfAbsent(member, new Member(Card.named(card))) == null;
    }

    public int add(String title, int copies) {
        return books.computeIfAbsent(title, t -> new Book()).add(copies);
    }

    public String borrow(String member, String title, int day) {
        Member who = members.get(member);
        Book book = books.get(title);
        if (who.has(book)) return "HAS IT";
        if (who.isFull()) return "LIMIT";
        if (!book.takeFor(who)) return "WAITING " + book.placeOf(who);
        return "DUE " + who.lend(book, day).due;
    }

    public int giveBack(String member, String title, int day) {
        Member who = members.get(member);
        Book book = books.get(title);
        if (!who.has(book)) return -1;
        book.comeBack();
        return who.giveBack(book).fee(day);
    }
}

class Member {
    final Card card;
    private final Map<Book, Loan> loans = new HashMap<>();

    Member(Card card) {
        this.card = card;
    }

    boolean has(Book book) {
        return loans.containsKey(book);
    }

    boolean isFull() {
        return loans.size() >= card.books;
    }

    Loan lend(Book book, int day) {
        Loan loan = new Loan(day);
        loans.put(book, loan);
        return loan;
    }

    Loan giveBack(Book book) {
        return loans.remove(book);
    }
}

class Loan {
    final int due;

    Loan(int day) {
        due = day + Card.DAYS;
    }

    int fee(int day) {
        return Math.max(0, day - due) * Card.FEE_PER_DAY;
    }
}

/** The copies of one book, and who gets the next one. */
class Book {
    private int owned;
    private int free;
    private final Set<Member> keptFor = new HashSet<>();
    private final List<Member> waiting = new ArrayList<>();

    int add(int copies) {
        owned += copies;
        for (int i = 0; i < copies; i++) comeBack();
        return owned;
    }

    /** One more copy: for the first who's waiting, or for anyone. */
    void comeBack() {
        if (waiting.isEmpty()) free++;
        else keptFor.add(waiting.remove(0));
    }

    boolean takeFor(Member member) {
        if (keptFor.remove(member)) return true;
        if (free == 0) return false;
        free--;
        return true;
    }

    int placeOf(Member member) {
        if (!waiting.contains(member)) waiting.add(member);
        return waiting.indexOf(member) + 1;
    }
}
